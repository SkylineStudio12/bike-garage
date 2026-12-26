# 3D bikes

One model per bike type: `road` (Road), `cross` (Gravel), `mountain` (MTB), `city` (Other).
`src/bike3d.js` draws them, `PART_3D` in `src/app.js` says which part type colours which part.

Every mesh is named `<part>__<material>`, for example `chain__chain` or `tyre_r__rub`
(`_f` front, `_r` rear). The materials are set in `src/bike3d.js`, the ambient occlusion is in
the vertex colours. `<kind>-shadow.webp` is the shadow on the floor (white = dark).

The models are exported from Blender and packed with `gltfpack -cc -kn -km -vp 14 -vn 8 -vc 8`.
