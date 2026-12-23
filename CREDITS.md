# Audio Credits & Licenses

Desk Clock uses a hybrid audio engine combining real recorded ambient loops (for natural rain, distant thunder, and campfire ambience) with local Web Audio API synthesis (for seamless brown noise, pink noise, timer chime, and offline fallback before first download).

## Recorded Ambient Loops (`sounds/`)

The three recorded MP3 loops are sourced from the open-source **[Moodist](https://github.com/remvze/moodist)** repository by **MAZE** (repository code licensed under the [MIT License](https://github.com/remvze/moodist/blob/main/LICENSE)).

Per Moodist's [Third-Party Assets notice](https://github.com/remvze/moodist#third-party-assets), individual sound recordings are provided under the **[Pixabay Content License](https://pixabay.com/service/license-summary/)** or **[Creative Commons Zero (CC0 1.0)](https://creativecommons.org/publicdomain/zero/1.0/)**.

| Local File | UI Layer | Upstream Source (`remvze/moodist`) | Upstream License | Processed Duration & Spec | Size | Processing |
| --- | --- | --- | --- | --- | --- | --- |
| `sounds/rain.mp3` | Mưa (Rain on Window) | `public/sounds/rain/rain-on-window.mp3` | Pixabay Content License / CC0 (via Moodist) | `33.07s`, stereo 44.1 kHz, 112 kbps MP3 | 453 KB | Edge silence trimmed (`-55 dB`), `loudnorm=I=-18:TP=-2:LRA=11`, metadata stripped |
| `sounds/thunder.mp3` | Mưa rào & Sấm (Thunder) | `public/sounds/rain/thunder.mp3` | Pixabay Content License / CC0 (via Moodist) | `58.04s`, stereo 44.1 kHz, 112 kbps MP3 | 794 KB | Active thunder rolls (`0s–58s`), edge silence trimmed (`-55 dB`), `loudnorm=I=-18:TP=-2:LRA=11`, metadata stripped |
| `sounds/campfire.mp3` | Lửa trại (Campfire) | `public/sounds/nature/campfire.mp3` | Pixabay Content License / CC0 (via Moodist) | `74.89s`, stereo 44.1 kHz, 112 kbps MP3 | 1.1 MB | Steady crackle segment (`30s–105s`), edge silence trimmed (`-55 dB`), `loudnorm=I=-18:TP=-2:LRA=11`, metadata stripped |

Total `sounds/` footprint: **~2.3 MB** (encoded with `ffmpeg` / `libmp3lame` for cross-browser compatibility on Android Chrome, iOS Safari, and desktop browsers).

## Locally Synthesized Audio (No External Files)

- **Brown Noise** (`brown`): 16-second stereo leaky-integrated Brownian noise buffer generated client-side with a 1-second equal-power crossfade and warm lowpass filter via the Web Audio API.
- **Pink Noise** (`pink`): 16-second stereo Paul Kellet 7-stage pink noise buffer generated client-side with a 1-second equal-power crossfade and gentle highpass/lowpass contour via the Web Audio API.
- **Timer Chime**: Soft 3-note harmonic bell synthesized client-side via Web Audio API oscillators.
- **Offline Fallback**: Lightweight procedural rain, distant rumble, and crackle beds automatically play if `sounds/*.mp3` has not finished loading yet or the device is offline before first cache.
