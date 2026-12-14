// One release is built and installed as a unit. No capability negotiation.
export const desktopRelease = {
  application: "corkoro",
  desktopProtocol: 3,
  version: "0.14.0",
} as const;

export function matchesDesktopRelease(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<typeof desktopRelease>;
  return (
    candidate.application === desktopRelease.application &&
    candidate.desktopProtocol === desktopRelease.desktopProtocol &&
    candidate.version === desktopRelease.version
  );
}
