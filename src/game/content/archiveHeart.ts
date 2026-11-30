import {
    ARCHIVE_CHARS,
    ARCHIVE_HEART,
    ArchiveCorner,
    ArchiveSeam,
} from "../scaperune/maps/archiveHeart";
import { FLOOR_SKINS } from "./floorSkins";
import { OCELLUS_ID, OCELLUS_NPCS, OCELLUS_SEQS, OCELLUS_SPOTS } from "./ocellus";
import type {
    ArenaFeatures,
    BossAttackDef,
    EnemyDef,
    FloorDef,
    FloorSkinDef,
    FloorTileRuleDef,
    LightingDef,
} from "./types";
import { createWardensFloor } from "./wardensFloor";

// The Archive's Heart as the game plays it (scaperune/maps/archiveHeart.ts is how it's built):
// its floor, its lights, what the fight reads off it, and Ocellus on the Heart. The design is
// docs/design/ocellus.md, 5. Built so far: the arena, with Ocellus standing on the Heart as a
// placeholder with nothing to throw (his fight is the design's next steps, section 13).
//
// Kept apart from content/ocellus.ts, which is ids alone and is read by weapons.ts and
// characters.ts: this reads the map, and the map reads the content.

const CORNERS: ArchiveCorner[] = ["ne", "nw", "se", "sw"];
const SEAMS: ArchiveSeam[] = ["n", "e", "s", "w"];

// World tiles, from arena tiles
const world = (tile: { x: number; y: number }) => ({
    x: ARCHIVE_HEART.origin.x + tile.x,
    y: ARCHIVE_HEART.origin.y + tile.y,
});
const worldMiddle = (tile: { x: number; y: number }) => {
    const w = world(tile);
    return { x: w.x + 0.5, y: w.y + 0.5 };
};

export const ARCHIVE_HEART_SPAWN = worldMiddle(ARCHIVE_HEART.start);
export const ARCHIVE_HEART_MIDDLE = worldMiddle(ARCHIVE_HEART.middle);
// Tiles south of him the player starts, for his intro
export const OCELLUS_START_DISTANCE = ARCHIVE_HEART.middle.y - ARCHIVE_HEART.start.y;

// The gates, a pair on each diagonal (rim and island), each its loc's tile and its mouth, the
// tile walked into, in world tiles. Dormant: what they do is the portals' step (design 11.1).
export const ARCHIVE_GATES = ARCHIVE_HEART.gates.map((pair) => ({
    corner: pair.corner,
    rim: { ...world(pair.rim), mouth: world(pair.rim.mouth) },
    island: { ...world(pair.island), mouth: world(pair.island.mouth) },
}));

// What the fight reads off it (BossIntroDef.atMiddle rises at the Heart)
export const ARCHIVE_HEART_FEATURES: ArenaFeatures = {
    rise: world(ARCHIVE_HEART.middle),
};

// The Archive's Guthixian floor tile (TFA_FLOORKIT_GUTHIXIAN01_TILE01, FLOOR_SKINS.archiveTile),
// grey-green stone, and its colours, from dark to light (the cache's HSL: hue 16, saturation 1)
const TILE_COLOURS = [16536, 16540, 16545, 16549];
// The same, in the rose's purple (hue 50, saturation 2), a shade lighter
const ROSE_COLOURS = [51484, 51488, 51493, 51497];
// A shade darker, for a floor that isn't all one stone
const DARK_COLOURS = [16532, 16536, 16540, 16545];
const recolour = (to: number[]): [number, number][] => TILE_COLOURS.map((c, i) => [c, to[i]]);

const SKIN = { tile: 0, dark: 1, rose: 2, heart: 3, stone: 4, bridge: 5 };
const SKINS: FloorSkinDef[] = [
    FLOOR_SKINS.archiveTile,
    { ...FLOOR_SKINS.archiveTile, recolor: recolour(DARK_COLOURS) },
    { ...FLOOR_SKINS.archiveTile, recolor: recolour(ROSE_COLOURS) },
    // The real room's centre piece (TFA_WALLKIT_ARCHIVE03_CENTER01): the Heart, its octagon's
    // corners filled by a tile stretched under it
    { ...FLOOR_SKINS.archiveDais, under: SKIN.dark },
    // The jump platforms (TFA_OCELLUS_PLATFORM_JUMP_MIDDLE), a rock a tile: the stepping stones,
    // on the floor while the seam's there
    { ...FLOOR_SKINS.archiveRock, under: SKIN.tile },
    // The lighter inset (TFA_FLOORKIT_GUTHIXIAN01_TILE02): the bridge
    FLOOR_SKINS.archiveInsetTile,
];

const chars = (...list: string[]) => ({ kind: "chars" as const, chars: list.join("") });

// Every tile, then what's special, then the groups the fight acts on (FloorActionDef): the Heart,
// each quadrant, seam and its stones, each island, and the bridge
const TILES: FloorTileRuleDef[] = [
    { skin: SKIN.tile, turn: "random" },
    { share: 0.3, skin: SKIN.dark },
    // The rose's spokes: the seams and the diagonals
    {
        where: chars(
            ...SEAMS.map((s) => ARCHIVE_CHARS.seam[s]),
            ...CORNERS.map((c) => ARCHIVE_CHARS.spoke[c]),
        ),
        skin: SKIN.rose,
    },
    // The Heart's one piece, never to fall until the very end
    {
        where: chars(ARCHIVE_CHARS.heart),
        skin: SKIN.heart,
        slab: [5, 5],
        turn: 0,
        type: "solid",
        group: "heart",
    },
    ...SEAMS.flatMap((s): FloorTileRuleDef[] => [
        { where: chars(ARCHIVE_CHARS.seam[s]), group: `seam_${s}` },
        { where: chars(ARCHIVE_CHARS.seam[s]), group: "seams" },
        { where: chars(ARCHIVE_CHARS.stone[s]), skin: SKIN.stone, group: `stones_${s}` },
        { where: chars(ARCHIVE_CHARS.stone[s]), group: "stones" },
    ]),
    ...CORNERS.flatMap((c): FloorTileRuleDef[] => [
        {
            where: chars(ARCHIVE_CHARS.quadrant[c], ARCHIVE_CHARS.spoke[c]),
            group: `quadrant_${c}`,
        },
        {
            where: chars(ARCHIVE_CHARS.island[c], ARCHIVE_CHARS.scenery[c]),
            group: `island_${c}`,
        },
        { where: chars(ARCHIVE_CHARS.island[c], ARCHIVE_CHARS.scenery[c]), group: "islands" },
        // The shelves and brazier stand here: nobody walks through, and shots stop
        { where: chars(ARCHIVE_CHARS.scenery[c]), type: "pillar" },
    ]),
    { where: chars(ARCHIVE_CHARS.bridge), skin: SKIN.bridge, group: "bridge" },
];

// The void's purple, from under the floor (the light in its seams as a tile's warned, far below)
const VOID_LIGHT = 0x8a4dff;

export const ARCHIVE_HEART_FLOOR: FloorDef = (() => {
    const rect = {
        x0: ARCHIVE_HEART.origin.x + ARCHIVE_HEART.box.x0,
        y0: ARCHIVE_HEART.origin.y + ARCHIVE_HEART.box.y0,
        x1: ARCHIVE_HEART.origin.x + ARCHIVE_HEART.box.x1,
        y1: ARCHIVE_HEART.origin.y + ARCHIVE_HEART.box.y1,
    };
    const wardens = createWardensFloor(rect);
    return {
        ...wardens,
        ascii: ARCHIVE_HEART.ascii,
        skins: SKINS,
        tiles: TILES,
        seed: 6120,
        glow: VOID_LIGHT,
        // Nothing under it yet: the lower Archive under the floor is a later step (the design's
        // 11.12), and until then nothing falls, so it's never seen
        under: undefined,
        // Nothing moves it but Ocellus, once his attacks are built
        script: [],
        loopSeconds: 60,
    };
})();

// Dim, the void's black round a lit platform: each island's brazier, the Heart's Guthixian green,
// and the void's purple in the gaps between the platform and its islands
const BRAZIER_LIGHT = { radius: 5, color: 0xff9a4a, intensity: 0.9, flicker: 0.2 };
export const ARCHIVE_HEART_LIGHTING: LightingDef = {
    ambient: 0.72,
    ambientColor: 0xd6d0ff,
    lights: [
        ...CORNERS.map((c) => {
            const island = ARCHIVE_HEART.islands[c];
            const x = c.endsWith("e") ? island.x1 : island.x0;
            const y = c.startsWith("n") ? island.y1 : island.y0;
            return { ...worldMiddle({ x, y }), ...BRAZIER_LIGHT };
        }),
        {
            ...ARCHIVE_HEART_MIDDLE,
            radius: 4,
            color: 0x9cf08a,
            intensity: 0.8,
            pulse: { amount: 0.25, seconds: 3 },
        },
        ...ARCHIVE_GATES.map((gate) => ({
            x: (gate.rim.x + gate.island.x) / 2 + 0.5,
            y: (gate.rim.y + gate.island.y) / 2 + 0.5,
            radius: 3.5,
            color: VOID_LIGHT,
            intensity: 0.7,
            pulse: { amount: 0.3, seconds: 4 },
        })),
    ],
    player: { radius: 3, color: 0xfff0d8, intensity: 0.5 },
};

// A stand-in, till his attacks are built (the design's 7.1, the next step): earth thrown at the
// tile you stood on, the design's Earth as a plain square (his projectile seq and its earth burst)
const EARTH_STAND_IN: BossAttackDef = {
    name: "Earth",
    kind: "blast",
    damage: 5,
    windup: 0.9,
    cooldown: 2,
    range: 30,
    weight: 1,
    seq: OCELLUS_SEQS.projectile,
    impactSpotAnim: OCELLUS_SPOTS.earthImpact,
    square: 3,
};

// Ocellus, the Keeper (phase 1's form), standing on the Heart: a placeholder, his hitpoints the
// design's (section 9), with one stand-in attack. His attacks and phases are the next steps.
export const OCELLUS_HITPOINTS = 16000;
export const OCELLUS_ENEMIES: EnemyDef[] = [
    {
        id: OCELLUS_ID,
        name: "Ocellus",
        npcId: OCELLUS_NPCS.keeper,
        idleSeq: OCELLUS_SEQS.keeperIdle,
        walkSeq: OCELLUS_SEQS.keeperWalk,
        attackSeq: OCELLUS_SEQS.charge,
        deathSeq: OCELLUS_SEQS.death,
        hp: OCELLUS_HITPOINTS,
        damage: 0,
        // He keeps to the Heart (phase 3's chase is to come)
        speed: 0,
        radius: 1.5,
        xp: 0,
        knockbackResist: 1,
        solid: true,
        sounds: { attack: -1, hit: -1, death: -1 },
        spawnMessage: "Ocellus awaits.",
        boss: {
            attackInterval: 1.2,
            attacks: [EARTH_STAND_IN],
            enrage: { message: "" },
            fallSeconds: 2,
            look: {
                title: "#9cf08a",
                subtitle: "#c9b0ff",
                edge: null,
                vignette: null,
                lean: true,
                dark: [8, 4, 18],
            },
            intro: {
                seconds: 3,
                riseAt: 0.5,
                title: "Ocellus",
                subtitle: "The Archive's Heart",
                distance: OCELLUS_START_DISTANCE,
                alone: true,
                atMiddle: true,
                holds: true,
                faces: true,
            },
        },
    },
];
