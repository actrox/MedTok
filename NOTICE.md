# MedTok notices

MedTok is an independent application implemented from
[`../MedTok-开发文档.md`](../MedTok-开发文档.md).

## GitTok attribution

The desktop stage / phone-shell layout, top tabs, full-screen feed and bottom
sheet interaction patterns, and several visual tokens are adapted from
**GitTok**, Copyright (c) 2026 liar, licensed under the MIT License (the same
license as this project). MedTok does not include GitTok's GitHub API,
login/token, comment, search or translation code. The full MIT license text
for this project is in [`LICENSE`](LICENSE).

## Starter content

- The neuron, heart-chamber and long-bone diagrams under
  `public/data/starter/` are original schematic illustrations created for
  MedTok and are offered under **CC BY 4.0** with attribution
  “MedTok 原创示意图”. They are teaching schematics, not clinical references.
- The example community-acquired pneumonia case is fictional and does not
  describe a real patient. It is example content, **not reviewed by a
  clinician**.
- The ABG reference ranges and formulas follow standard textbook teaching
  formulas. They are covered by automated tests, but **have not yet received
  clinical sign-off**. The UI therefore labels them as examples pending
  review.

## Third-party software

The app is built with Next.js, React, Dexie, ts-fsrs, Zod, JSZip,
react-markdown, remark-gfm, rehype-sanitize and Capacitor. Each dependency
keeps its own license in `node_modules/<package>/LICENSE*`. The generated
Android project is based on the Capacitor 9 Android template.
