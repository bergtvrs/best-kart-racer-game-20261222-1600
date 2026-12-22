# PASAR GRAND PRIX: drift 12 stalls, dodge 36 crates - 8 racers, 5 laps, 18 power-ups, 24 feats on a neon night-market circuit

[![Kompetisi](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![Rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/bergtvrs/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![Reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/bergtvrs/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)

Kart racer pseudo-3D di sirkuit pasar malam neon, canvas 2D, offline penuh —
tanpa network, tanpa aset eksternal, semua digambar dan disintesis di kode.
Kamu start dari posisi 8 dan harus menyalip 7 rival dalam 5 lap.

## Isi berangka

- **12 lapak bernama** di pinggir sirkuit: Sate Bara, Es Kelapa, Bakso Peluru,
  Kopi Tubruk, Martabak Bulan, Sosis Bakar, Jagung Serut, Teh Poci, Roti Bakar,
  Pisang Epe, Nasi Kucing, Wedang Ronde — masing-masing dengan tenda belang,
  papan nama, lampion, dan tumpukan dagangan.
- **36 peti rintangan** di permukaan jalan: nabrak = kecepatan anjlok (atau
  perisai yang menahan), menghindar bersih dihitung untuk feats.
- **8 pembalap** beda nama dan warna kart: BARA (kamu), SINTA, JOKO, RARA,
  DIMAS, PUTRI, BIMO, TANIA — AI memilih jalur, menghindari peti, drift di
  tikungan tajam, dan memakai item.
- **5 lap** dengan lap counter, posisi x/8, leaderboard live 8 nama + gap,
  minimap sirkuit, speedometer, drift meter, slipstream meter, dan item slot.
- **18 power-up bernama**: Cabai Turbo, Payung Shield, Pisang Licin, Petasan,
  Kembang Api, Es Batu, Sambal Buta, Kipas Angin, Magnet Koin, Bintang Pasar,
  Roda Cadangan, Sirup Boost, Ketapel, Jaring Ikan, Lampion Terang, Bom Bau,
  Perisai Wajan, Angin Ribut — dari kotak `?` di jalan (6 baris per lap).
- **24 feats** di panel samping dengan centang saat tercapai.
- **Shortcut gang sempit** di bahu kanan: potong tikungan untuk bonus jarak.
- **Slipstream**: nempel di belakang rival mengisi meter untuk boost gratis.
- **Drift boost**: tahan drift di tikungan, lepas untuk turbo.
- **Spin-out sekali** saat kena zap/hazard — perisai menahan satu serangan.
- Suara WebAudio synth (mesin, beep countdown, pickup, boost, fanfare),
  autopilot demo deterministik di layar judul (seed tetap).

## Cara main

| Input | Aksi |
|---|---|
| W / ↑ | gas |
| S / ↓ | rem / mundur pelan |
| A D / ← → | belok |
| Shift / Space | drift (lepas setelah meter penuh = boost) |
| E / Enter | pakai item |
| P | pause |
| R | restart |
| M | suara on/off |
| T | autopilot on/off |
| Mouse | tombol START/ITEM/PAUSE/SUARA, klik jalan = pakai item |

Jalankan lokal: `node serve.ts` lalu buka http://localhost:8080, atau buka
`game/index.html` lewat server statis apa pun. Screenshot staging deterministik:
`?shot=grid`, `?shot=drift`, `?shot=items`, `?shot=podium` (tambah `&seed=N`
untuk seed balapan lain).

## Struktur file

```
game/index.html          canvas 1280x800 + preload modul
game/src/track-data.js   data sirkuit: 12 lapak, 36 peti, 18 power-up, 24 feats, 8 pembalap
game/src/kart-physics.js fisika satu kart: drift, boost, slipstream, spin-out
game/src/ai-racers.js    simulasi balapan + AI + autopilot deterministik
game/src/items.js        efek 18 power-up, hazard, proyektil
game/src/road-renderer.js renderer pseudo-3D: jalan, lapak, peti, kart, langit neon
game/src/hud.js          posisi/lap, minimap, leaderboard, meter, panel power-up & feats
game/src/screens.js      layar judul, grid start, countdown, pause, podium
game/src/input.js        keyboard + mouse
game/src/sound.js        WebAudio synth
game/src/main.js         loop, state machine, shot modes
main.ts                  menyalin game/ + screenshots/ dan menulis dossier.json
screenshots/             4 screenshot JPEG 1280x800
shots.json               daftar shot mode untuk screenshot
```
