export const sky = `<div class="sky" aria-hidden="true">
      <svg class="stars" width="100%" height="100%"></svg>
      <div class="orb">
        <svg class="sun" viewBox="0 0 100 100">
          <defs>
            <linearGradient id="sunlight" x2="0" y2="1">
              <stop stop-color="#fffef0" stop-opacity=".88" />
              <stop offset="1" stop-color="#fff8cd" stop-opacity=".6" />
            </linearGradient>
            <linearGradient id="solar-rim" x2="0" y2="1">
              <stop stop-color="#fffef3" />
              <stop offset=".58" stop-color="#fffcdd" stop-opacity=".8" />
              <stop offset="1" stop-color="#fff6d6" stop-opacity=".15" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="39"
            fill="url(#sunlight)"
            stroke="url(#solar-rim)"
          />
        </svg>
        <svg class="moon" viewBox="0 0 100 100">
          <defs>
            <linearGradient id="moonlight">
              <stop stop-color="#fff8d9" />
              <stop offset="1" stop-color="#fff6d9" stop-opacity=".48" />
            </linearGradient>
          </defs>
          <path
            d="M50 6A44 44 0 0 0 50 94A23 44 0 0 1 50 6Z"
            fill="url(#moonlight)"
          />
        </svg>
      </div>

      <!-- The cloud edges and their colour share a path so they move together. -->
      <svg class="clouds west" viewBox="0 0 600 240">
        <defs>
          <linearGradient id="vapour" x2="0" y2="1">
            <stop stop-color="var(--rim)" stop-opacity=".85" />
            <stop offset=".32" stop-color="var(--cloud)" stop-opacity=".64" />
            <stop offset=".73" stop-color="var(--shade)" stop-opacity=".23" />
            <stop offset="1" stop-color="var(--shade)" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="silk" x2="0" y2="1">
            <stop stop-color="var(--rim)" stop-opacity=".74" />
            <stop offset=".52" stop-color="var(--cloud)" stop-opacity=".42" />
            <stop offset="1" stop-color="var(--cloud)" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="contour" x2="0" y2="1">
            <stop stop-color="var(--rim)" />
            <stop offset=".45" stop-color="var(--rim)" stop-opacity=".88" />
            <stop offset=".78" stop-color="var(--shade)" stop-opacity=".13" />
            <stop offset="1" stop-color="var(--shade)" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g class="mist">
          <path
            class="silk"
            d="M-46 33C83 45 105 84 218 75C167 82 141 84 104 80C37 73 17 51-46 65Z"
          />
          <path
            class="vapour"
            d="M-46 69C24 64 63 101 121 92C144 76 163 79 173 78C190 50 238 43 262 80Q282 78 299 94C331 82 345 112 411 115C459 116 492 121 540 132C421 114 392 143 261 135C109 124 51 148-46 133Z"
          />
          <path
            class="silk"
            d="M256 44C305 44 336 24 365 33C382 29 393 38 439 40C411 42 332 43 256 44Z"
          />
        </g>
        <g class="drift">
          <path
            class="vapour"
            d="M-46 101C28 72 73 127 131 111Q172 98 199 120C238 115 249 134 300 136C370 137 420 158 484 145C406 167 351 147 289 160C191 177 64 147-46 174Z"
          />
          <path
            class="silk lit"
            d="M-46 122C-9 119 28 140 91 137C136 128 143 144 216 147C162 154 142 149 109 158C65 166 37 148-46 153Z"
          />
          <path
            class="silk"
            d="M111 181C192 186 269 154 411 177C310 168 217 194 111 181Z"
          />
        </g>
      </svg>
      <svg class="clouds east" viewBox="0 0 600 240">
        <g class="mist">
          <path
            class="silk lit"
            d="M645 26C488 32 513 83 316 85C493 103 519 44 645 54Z"
          />
          <path
            class="vapour"
            d="M645 58C561 55 572 82 512 80C446 77 462 124 391 122C310 118 255 151 142 136C305 161 388 134 460 139C536 146 581 124 645 128Z"
          />
        </g>
        <g class="drift">
          <path
            class="vapour"
            d="M645 95C582 86 559 126 497 113C476 99 462 100 450 102C416 77 372 95 361 119C332 117 323 134 293 139C230 149 174 137 112 156C208 143 271 169 378 158C508 145 566 177 645 154Z"
          />
          <path
            class="silk lit"
            d="M645 124C574 118 550 159 458 133C425 124 416 137 394 137C347 135 323 151 266 152C343 156 374 147 445 156C519 165 591 131 645 149Z"
          />
          <path
            class="silk"
            d="M645 172C503 147 455 190 290 177C408 202 515 166 645 188Z"
          />
        </g>
      </svg>
      <svg class="birds" viewBox="0 0 134 55" fill="currentColor">
        <path d="M1 36q8-1 13 4 4-7 15-8-10 3-14 11l-2 .2Q9 38 1 36Z" />
        <path d="M36 18q12 0 17 7 7-9 19-8-12 2-18 11h-2q-5-8-16-10Z" />
        <path d="M82 30q7 0 11 4 4-6 12-6-8 2-11 8h-2q-4-5-10-6Z" />
        <path d="M115 6q4-1 8 2 3-4 10-5-7 3-9 7h-2q-3-3-7-4Z" />
      </svg>
      <div class="grain"></div>
      <div class="reading-light"></div>
    </div>


      <button
        id="clock"
        aria-controls="picker"
        aria-expanded="false"
        title="预览一天中的天空"
      >
        <svg
          class="mark"
          viewBox="0 0 44 36"
          width="44"
          height="36"
          aria-hidden="true"
        >
          <g class="day-mark">
            <path
              d="M11 22a11 11 0 0 1 22 0M22 2v5M8 8l3.5 3.5M36 8l-3.5 3.5M3 15l4 1.5M41 15l-4 1.5M14.5 4l1.3 3.4M29.5 4l-1.3 3.4"
            />
          </g>
          <path
            class="night-mark"
            d="M30 22A10 10 0 0 1 20 5 12.5 12.5 0 0 0 12 22M30 6v6m-3-3h6"
          />
          <path d="M1.5 22h41M8 27h28m-21 5h14" />
        </svg>
        <time id="time">06:30</time>
        <svg
          class="chevron"
          viewBox="0 0 12 8"
          width="10"
          height="8"
          aria-hidden="true"
        >
          <path
            d="m1 1.5 5 5 5-5"
            stroke="currentColor"
            fill="none"
            stroke-width="1.3"
          />
        </svg>
      </button>
      <section id="picker" aria-label="天空预览" hidden>
        <div class="picker-row">
          <label for="hour">预览天空</label>
          <button id="live">跟随本地时间</button>
        </div>
        <input type="range" id="hour" min="0" max="1439" step="1" value="390" />
        <div class="picker-row presets">
          <button data-hour="5.6">05:36</button>
          <button data-hour="6.25">06:15</button>
          <button data-hour="12">12:00</button>
          <button data-hour="17.75">17:45</button>
          <button data-hour="18.8">18:48</button>
          <button data-hour="22">22:00</button>
        </div>
      </section>`;
