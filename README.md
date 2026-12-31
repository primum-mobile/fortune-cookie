# Fortune Cookie — 108 Authentic Oracles

Interactive Three.js mobile experience featuring a Blender Cycles path-traced fortune cookie, real-time HDR + AgX + Temporal AA + Optical Macro Depth of Field + Warm Film Halation rendering, procedural Web Audio biscuit crunch & haptics, and 108 authentic bilingual fortunes spanning the *I Ching*, Daoist classics (*Dao De Jing*, *Zhuangzi*, *Cai Gen Tan*), Chinese & Taiwanese Chan, Japanese Zen & *Omikuji*, Chinese & Taiwanese temple fortune sticks, folk *xiehouyu*, and classic fortune cookie archives.

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Re-bake Cycles Lightmaps (Blender 5+)

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -noaudio -P scripts/build_and_bake.py
```
