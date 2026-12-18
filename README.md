[中文](README.zh-CN.md)

# 流光 (Liuguang)

Liuguang (流光, "flowing light") is an appearance plugin for [Orca](https://orca.dev), version 1.4.300 or later. It adds:

- **Themes.** Ten themes, eight dark and two light, each with three accent colors: 30 app themes and 10 terminal palettes. Your chat messages take the accent color too.
- **Wallpapers.** Each theme comes with a still wallpaper and a seamless 30-second video wallpaper.
- **Status bar.** One item that shows what your agents are doing: working and for how long, waiting for you, or done and how long it took.
- **Pets.** Three pixel pets (Whale, Glimmer and Paper Crane) that you can export from the panel and import into Orca's pet feature.
- **A sidebar panel** to browse the themes, preview the wallpapers, pick a pet and read the setup steps. The panel and the status bar speak English or Chinese, following Orca's interface language.

![The Galaxy theme with the Liuguang panel](images/screenshot-1-galaxy-look.jpg)

| | |
|---|---|
| ![Rice Paper and the Wallpaper tab](images/screenshot-2-paper-wall.jpg) | ![Rainy Neon, the Pets tab and the status bar](images/screenshot-3-neon-pet.jpg) |
| ![Aurora Voyage and the About tab](images/screenshot-4-aurora-about.jpg) | ![Embers and the Wallpaper tab](images/screenshot-5-embers-wall.jpg) |

The panel at its narrowest sidebar width (220 px), all four tabs:

![The panel at 220 px](docs/en-narrow-panel.jpg)

All screenshots were taken in an isolated development build of Orca 1.4.312, with a scripted demo conversation; no real model or account was involved.

## Install

In Orca, open Settings › Plugins, find **流光** in the community catalog and press Install, or use this link: [Open in Orca](https://orca.dev/plugins/zengwenliang416.liuguang?catalog=community).

Orca asks you to approve the access below once. Then:

1. In Settings › Appearance › Interface, set Light theme and Dark theme to themes whose names start with "流光 · ".
2. In Settings › Appearance › Terminal, open Advanced › Window and set Background Opacity to 0.6 so the wallpaper shows through.
3. To use a pet, export it on the panel's Pets tab, turn on Settings › Experimental › Pet, then in the status bar pet menu choose Choose pet › Import .codex-pet bundle… and pick the exported folder.

## Access it asks for

| Access | Why |
|---|---|
| Background process (`trusted-worker`, `main: src/worker.ts`) | Keeps the status bar item up to date and times the running task. When you export a pet, it copies the pet bundle to `~/Downloads/Liuguang Pets/<name>` (or `~/Downloads/流光桌宠/<name>` in Chinese). It never goes online and never reads your workspace files. |
| `agent:read` | Receives `agent.status.changed` events, and reads the agents already running once at start with `agents.list`, to know whether a task is working, waiting for you or done. |
| `storage:own` | Remembers the pet you pick, the interface language the panel passes to the background process, and the accent and opacity you set in the panel. |
| `appearance:write` | Only when you click in the panel, and only on an Orca build that offers the matching host methods (see [Orca builds with appearance methods](#orca-builds-with-appearance-methods)): selects one of these themes, publishes your own accent color over the current wallpaper, and sets Background Opacity. Official Orca does not offer these methods yet; there the panel shows where to change each in Settings, and the permission is never used. |

Orca's manifest has no field for the reason behind each capability, so the reasons are written here and on the panel's About tab.

## Languages

The panel and the status bar follow Orca's interface language: Chinese for any `zh` locale, English for everything else. All their text lives in two tables, `src/strings/zh-CN.ts` and `src/strings/en.ts`, and tests check that both have the same keys, that neither mixes in the other language, and that no other source file holds UI text.

Orca hands the panel its language when the panel opens and does not announce later changes. The background process cannot read the language at all, so the panel passes it on and the background process stores it with `storage:own`. After you change Orca's language, close and reopen the Liuguang panel; the panel and the status bar then switch together.

### Why the theme names are Chinese

Orca's plugin manifest cannot be localized: the plugin name, its description and every theme title are single strings, and Orca's theme picker shows them as written. Liuguang keeps these in Chinese. In the English panel each theme appears under its Chinese title with an English gloss, for example "极光夜航 (Aurora Voyage)", so you can find it in the theme picker.

| Theme title | Meaning | Accents |
|---|---|---|
| 流光 · 曜石流光 | Obsidian Glow (dark, warm) | 香槟 Champagne, 玫瑰金 Rose Gold, 青瓷 Celadon |
| 流光 · 极光夜航 | Aurora Voyage (dark, cool) | 极光青 Aurora Teal, 星紫 Star Violet, 冰蓝 Ice Blue |
| 流光 · 深海 | Deep Sea (dark, cool) | 碧波 Sea Green, 水母紫 Jellyfish Violet, 珊瑚粉 Coral Pink |
| 流光 · 星河 | Galaxy (dark, vivid) | 星云紫 Nebula Violet, 银河粉 Milky Way Pink, 星光蓝 Starlight Blue |
| 流光 · 雨夜霓虹 | Rainy Neon (dark, vivid) | 霓虹粉 Neon Pink, 电光青 Electric Cyan, 夜紫 Night Violet |
| 流光 · 余烬 | Embers (dark, warm) | 绯红 Crimson, 烬白 Ash White, 暮紫 Dusk Violet |
| 流光 · 萤火竹林 | Firefly Bamboo (dark, cool) | 萤绿 Firefly Green, 竹青 Bamboo Green, 月白 Moon White |
| 流光 · 雪夜 | Snowy Night (dark, cool) | 冰川蓝 Glacier Blue, 月光银 Moonlight Silver, 雪青 Lilac |
| 流光 · 晨雾 | Morning Mist (light) | 石板蓝 Slate Blue, 松绿 Pine Green, 赭石 Ochre |
| 流光 · 宣纸 | Rice Paper (light) | 朱砂 Vermilion, 黛蓝 Indigo, 竹青 Bamboo Green |

A theme's full title is the family and the accent, such as "流光 · 星河 · 星云紫". The terminal palettes are named by family alone, such as "流光 · 星河".

## Orca builds with appearance methods

Official Orca does not offer the host methods below yet. On an Orca build that does (host API 1.12, Orca 1.4.312 or later), the panel adds a control for each one it finds:

| Host method | Control in the panel |
|---|---|
| `appearance.selectTheme` | Click an accent in the theme list to switch to that theme. |
| `appearance.applyKeepingBackground` | Apply any accent color while keeping the current wallpaper. |
| `appearance.setBackgroundOpacity` | Set Background Opacity with a slider. |

The background process asks for each method with `orca.host.has`, so a control appears only when its method exists.

Some Orca builds also accept two theme fields official Orca refuses: `glass` (the chat, your bubbles, the input box and both sidebars turn translucent and blur the wallpaper) and `composer` (a smooth caret and a focus edge in the accent). The committed themes leave them out, so this plugin validates and lists on official Orca. `node scripts/build-custom.mjs` writes a copy with both fields to `out/orca-custom` (not committed), taking each family's glass and the composer shape from `custom/look.json`; install that folder on a build that accepts `glass` and `composer`. Each family's glass tint is the lowest at which body text keeps 7:1 and muted text 4.5:1 over the brightest blurred pixel of its brightest wallpaper frame (darkest for the light themes).

## How much wallpaper you see

Orca lets the wallpaper through only when Background Opacity is below 1. Terminals show 1 minus that value; in a chat, the chat backdrop stays at least 80% opaque, so the wallpaper shows at most 20%, and message bubbles, code blocks and the input box stay opaque. The video plays only while the window is in front, and only the still image shows when your system has Reduce motion on.

## Original artwork

The wallpapers and the pets are original images made for this plugin with AI image generation, then graded, cropped, animated and pixelized for Orca. They do not reproduce any existing artwork or character.

## Development

There is no build step: Orca loads the TypeScript as written.

```sh
orca plugin types .     # writes .orca/types for the type check
npx tsc -p .            # type check
orca plugin test .      # status logic, worker, strings tables, theme and media limits, pet bundles
orca plugin validate .
node scripts/build-custom.mjs && orca plugin validate out/orca-custom   # the build with glass and composer
```

The plugin is 120 files and 44.6 MiB, under Orca's limits of 2,000 files and 50 MiB.

## License

[MIT](LICENSE)
