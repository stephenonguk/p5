# Fonts

The pages load trimmed copies, made from the full fonts in `src/` with
fontTools (`pip install fonttools brotli`). If a page needs a character
that isn't in a trimmed file, add it here and rebuild.

```bash
cd fonts
# Inter, variable (weight + optical size kept): Latin, punctuation, arrows.
pyftsubset src/InterVariable.ttf --unicodes="U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+20AC,U+2122,U+2190-2193,U+2212" --layout-features='kern,liga,calt,case,tnum,ss01' --flavor=woff2 --output-file=InterVariable-latin.woff2
# Inter ExtraBold: just the letters of "Paid", for the 3D type in Bills.
# Stays TTF: p5's loadFont (opentype.js) can't read WOFF2.
pyftsubset src/Inter-ExtraBold.ttf --text="Paid" --layout-features='kern' --output-file=Inter-ExtraBold-Paid.ttf
# Pirata One: just the $ on the coins.
pyftsubset src/PirataOne-Regular.ttf --text='$' --flavor=woff2 --output-file=PirataOne-dollar.woff2
```
