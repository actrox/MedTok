import type { ImageMime, MaskShape } from "../schema";

/** Definition emitted by scripts/build-starter.mjs and imported into the app. */
export interface StarterImageSeed {
  id: string;
  file: string;
  mime: ImageMime;
  width: number;
  height: number;
  title: string;
  prompt: string;
  tags: string[];
  difficulty: 1 | 2 | 3;
  license: string;
  attribution: string;
  masks: {
    id: string;
    shape: MaskShape;
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  }[];
}
