"""Hold a filesystem lock until the CLI commits or closes its input pipe."""
import ctypes
import errno
import fcntl
import hashlib
import json
import os
import plistlib
import stat
import subprocess
import sys


def reply(**fields):
    print(json.dumps(fields), flush=True)


def io_error(number, *, committing=False, operation=None):
    if committing and number == errno.EIO:
        reply(code="COMMIT_UNKNOWN")
        return
    # Do not return exception strings: they may include a private path.
    reply(code="IO_ERROR", error=errno.errorcode.get(number), operation=operation)


def valid_carrier(st):
    return stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_size == 0


def open_carrier(slots, name):
    flags = os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK
    existing = None
    try:
        lock = os.open(name, flags | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=slots)
    except (FileExistsError, FileNotFoundError):
        # Concurrent first use on APFS can report ENOENT during creation.
        # Only reuse a verified peer file. Never create again or retry flock.
        existing = os.stat(name, dir_fd=slots, follow_symlinks=False)
        if not valid_carrier(existing):
            return None
        lock = os.open(name, flags, dir_fd=slots)
    opened = os.fstat(lock)
    if not valid_carrier(opened) or (
        existing is not None and not os.path.samestat(existing, opened)
    ):
        os.close(lock)
        return None
    return lock


def open_lock_files(parent_fd, name, directory_flags, linux):
    # Keep native lookups relative to pinned directories. The stage labels
    # distinguish lookup errors from a failed flock without exposing paths.
    operation = "open-state"
    try:
        state_fd = os.open(".corkoro-state", directory_flags, dir_fd=parent_fd)
        operation = "mkdir-slots"
        try:
            os.mkdir("slots", 0o700, dir_fd=state_fd)
        except FileExistsError:
            pass
        operation = "open-slots"
        slots = os.open("slots", directory_flags, dir_fd=state_fd)
        if any(os.fstat(fd).st_dev != os.fstat(parent_fd).st_dev for fd in (state_fd, slots)):
            reply(code="TRANSACTION_UNSUPPORTED")
            return
        if linux:
            # ext4 can enable case folding per directory (FS_IOC_GETFLAGS).
            import array
            operation = "check-flags"
            flags = array.array("l", [0])
            for fd in (slots, parent_fd):
                fcntl.ioctl(fd, 0x80006601 | (flags.itemsize << 16), flags)
                if flags[0] & 0x40000000:
                    reply(code="TRANSACTION_UNSUPPORTED")
                    return
        # Native lookup preserves filename equivalence for concurrent init.
        operation = "open-carrier"
        lock = open_carrier(slots, name)
        if lock is None:
            reply(code="UNSAFE_TRANSACTION_STATE")
            return
        operation = "flock"
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            reply(code="CONFIG_BUSY")
            return
        return state_fd
    except OSError as exc:
        io_error(exc.errno, operation=operation)


def supported(directory):
    while not os.path.exists(directory):
        directory = os.path.dirname(directory)
    if sys.platform == "linux":
        kind = subprocess.check_output(
            ["/usr/bin/findmnt", "-n", "-o", "FSTYPE", "-T", directory]
        ).strip()
        return kind == b"ext4"
    device = subprocess.check_output(["/bin/df", "-P", directory]).splitlines()[-1].split()[0]
    if not device.startswith(b"/dev/"):
        return False
    info = plistlib.loads(subprocess.check_output(["/usr/sbin/diskutil", "info", "-plist", device]))
    return info.get("FilesystemType") == "apfs"


def preserve_access(original, candidate, libc):
    source = os.fstat(original)
    staged = os.fstat(candidate)
    if (source.st_uid, source.st_gid) != (staged.st_uid, staged.st_gid):
        os.fchown(candidate, source.st_uid, source.st_gid)
    os.fchmod(candidate, source.st_mode & 0o777)
    if sys.platform == "darwin":
        if libc.fcopyfile(original, candidate, None, 1) != 0:  # COPYFILE_ACL
            raise OSError(ctypes.get_errno(), "copy access ACL")
    else:
        acl = "system.posix_acl_access"
        if acl in os.listxattr(original):
            os.setxattr(candidate, acl, os.getxattr(original, acl))
        elif acl in os.listxattr(candidate):
            os.removexattr(candidate, acl)


def commit():
    target = json.loads(input())["path"]
    parent, name = os.path.split(target)
    libc = ctypes.CDLL(None, use_errno=True)
    linux = sys.platform == "linux"
    exclusive = getattr(libc, "renameat2" if linux else "renameatx_np", None)
    try:
        available = exclusive is not None and supported(parent)
    except FileNotFoundError:
        available = False
    if not available:
        reply(code="TRANSACTION_UNSUPPORTED")
        return
    reply(status="supported")
    request = json.loads(input())
    directory_flags = os.O_DIRECTORY | os.O_NOFOLLOW
    parent_fd = os.open(parent, directory_flags)
    if request.get("action") == "install-state":
        result = exclusive(parent_fd, os.fsencode(os.path.basename(request["stage"])),
                           parent_fd, b".corkoro-state", 1 if linux else 4)
        # A competing initializer may already have populated the destination.
        # The caller still verifies its marker and acquires the normal lock.
        if result and ctypes.get_errno() not in (errno.EEXIST, errno.ENOTEMPTY):
            raise OSError(ctypes.get_errno(), "install transaction directory")
        reply(status="ready")
        request = json.loads(input())
    if request.get("action") != "lock":
        return
    state_fd = open_lock_files(parent_fd, name, directory_flags, linux)
    if state_fd is None:
        return
    reply(status="ready")
    request = json.loads(input())
    temp = os.path.basename(request["temp"])
    expected = request["expected"]
    if expected is not None:
        try:
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent_fd)
        except FileNotFoundError:
            reply(code="CONFIG_CHANGED")
            return
        with os.fdopen(fd, "rb") as original:
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                reply(code="UNSAFE_TRANSACTION_STATE")
                return
            if "sha256:" + hashlib.sha256(original.read()).hexdigest() != expected:
                reply(code="CONFIG_CHANGED")
                return
            candidate = os.open(temp, os.O_RDWR | os.O_NOFOLLOW, dir_fd=state_fd)
            try:
                preserve_access(fd, candidate, libc)
            finally:
                os.close(candidate)
        try:
            os.replace(temp, name, src_dir_fd=state_fd, dst_dir_fd=parent_fd)
        except OSError as exc:
            io_error(exc.errno, committing=True)
            return
    else:
        result = exclusive(state_fd, os.fsencode(temp), parent_fd, os.fsencode(name), 1 if linux else 4)
        if result:
            error = ctypes.get_errno()
            if error == errno.EEXIST:
                reply(code="CONFIG_EXISTS")
                return
            io_error(error, committing=True)
            return
    reply(status="committed")


try:
    commit()
except EOFError:
    pass
except subprocess.SubprocessError:
    reply(code="TRANSACTION_UNSUPPORTED")
except OSError as exc:
    io_error(exc.errno)
