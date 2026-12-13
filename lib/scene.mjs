// Room photo -> Objects (with sizes, mount, surface) + the scene fields of the 7-key caption. Cached by image hash.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { askJSON, imageBlock } from './llm.mjs';

const CACHE = fileURLToPath(new URL('../cache/scenes/', import.meta.url));
const SURFACES = ['wood', 'glass', 'ceramic', 'paper', 'cardboard', 'rubber', 'felt', 'metal', 'plastic', 'fabric', 'stone'];
const Obj = z.object({
  id: z.string().describe('short slug, unique'),
  name: z.string().describe('what it is, e.g. "amber glass growler" or "row of standing coffee bags"'),
  where: z.string().describe('where it is in the photo, as a phrase that fits after the name, e.g. "on the top right shelf"'),
  kind: z.enum(['furniture', 'shelf_item', 'tv', 'appliance', 'lamp', 'decor', 'container', 'window', 'ceiling', 'duct_pipe', 'other']).describe('window = a large glass pane or glass door; ceiling = suspended ceiling tiles; duct_pipe = ceiling ducts, pipes or sprinklers'),
  w: z.number().describe('width in metres'), d: z.number().describe('depth in metres'), h: z.number().describe('height in metres'),
  cg: z.number().describe('centre-of-mass height as a fraction of h (0.5 uniform, 0.6-0.7 top-heavy)'),
  mount: z.enum(['floor', 'table', 'shelf', 'wall', 'hanging', 'ceiling']).describe('what it stands on or hangs from; ceiling = fixed to or under the ceiling'),
  elevation: z.number().describe('height of its base above the floor, metres'),
  surface: z.enum(SURFACES).describe('material of its base where it touches the support'),
  brittle: z.boolean(), mass: z.number().describe('kg, rough'),
  nearPeople: z.boolean().describe('over or next to where people sit, sleep or walk'),
  box: z.array(z.number()).describe('tight bounding box in pixels of the 1248x704 image: [left, top, right, bottom]'),
  floorY: z.number().describe('pixel row (0-704) of the floor directly below this object, where it would land if it fell'),
});
const Scene = z.object({
  objects: z.array(Obj).describe('the 6-14 objects and building parts that matter most in an earthquake; group identical small items into one entry'),
  video_style: z.string(), lighting: z.string(), perspective_view: z.string(),
  init_frame_visual_description: z.string().describe('a dense, literal description of the first frame: layout, every object, colours, people'),
  people: z.array(z.object({ display_name: z.string(), subject_attribute: z.string().describe('appearance and position') })),
});

const SYSTEM = `You are a seismic safety engineer reading a photo of a room to prepare an earthquake contents-hazard assessment and a video caption.
List the objects that could slide, rock, topple or fall in strong shaking: shelf items, tall furniture, TVs, lamps, glassware, stacks.
Also list the room's own nonstructural parts that are visible (FEMA E-74): large window panes and glass doors (kind window, mount wall), suspended ceiling tiles (kind ceiling, mount ceiling), ceiling ducts, pipes and sprinklers (kind duct_pipe, mount ceiling), pendant lamps (mount hanging), and hung decorations, signs and art (mount wall). Skip a part if it is not visible.
Estimate real-world sizes from context (door ~2.0 m, counter ~0.9 m, coffee bag ~0.2 m tall, paper cup ~0.1 m). Be honest and typical, not dramatic.
"where" must let a video model find the object in the frame. Describe the frame literally, as a camera sees it, without mentioning earthquakes.
The image is exactly 1248 x 704 pixels. Give each object's tight bounding box in those pixels, and the pixel row of the floor directly below it (for an object standing on the floor, its own bottom edge).`;
const SCENE_VERSION = 'v3-room'; // bump when the schema changes so old cached readings are not reused

export const hashFile = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** { objects[] (box and floorY as 0..1 fractions), scene:{video_style, lighting, perspective_view, init_frame_visual_description, subjects[]}, people[] } */
export async function readScene(image) {
  const key = `${hashFile(image)}-${SCENE_VERSION}`, file = path.join(CACHE, `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const fallback = path.join(path.dirname(image), `${path.parse(image).name}.scene.json`); // hand-written presets
  const out = await askJSON({
    system: SYSTEM, effort: 'medium', schema: Scene,
    content: [imageBlock(image), { type: 'text', text: 'Read this room for the earthquake simulation.' }],
  });
  const raw = out ?? (fs.existsSync(fallback) ? JSON.parse(fs.readFileSync(fallback, 'utf8')) : null);
  if (!raw) throw new Error('could not read the room (no Claude key and no preset scene)');
  const res = {
    // boxes come back in pixels of the 1248x704 frame; store fractions so any frame size can use them
    objects: raw.objects.map((o) => {
      const [x0, y0, x1, y1] = o.box ?? [0, 0, 0, 0];
      const box = [clamp01(Math.min(x0, x1) / 1248), clamp01(Math.min(y0, y1) / 704), clamp01(Math.max(x0, x1) / 1248), clamp01(Math.max(y0, y1) / 704)];
      return { ...o, box, floorY: clamp01((o.floorY ?? Math.max(y0, y1)) / 704) };
    }),
    people: raw.people ?? [],
    scene: {
      video_style: raw.video_style, lighting: raw.lighting, perspective_view: raw.perspective_view,
      init_frame_visual_description: raw.init_frame_visual_description, subjects: [],
    },
  };
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(res, null, 2));
  return res;
}
