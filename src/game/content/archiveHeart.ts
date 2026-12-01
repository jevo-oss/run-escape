import {
    ARCHIVE_CHARS,
    ARCHIVE_HEART,
    ArchiveCorner,
    ArchiveSeam,
} from "../scaperune/maps/archiveHeart";
import { FLOOR_SKINS } from "./floorSkins";
import {
    ANCHOR_ICON,
    ANCHOR_LOC,
    ANCHOR_SEQ,
    ARTEFACT_ICONS,
    ARTEFACT_LOCS,
    COLLAPSE_IDS,
    OCELLUS_ID,
    OCELLUS_NPCS,
    OCELLUS_SEQS,
    OCELLUS_SOUNDS,
    OCELLUS_SPOTS,
} from "./ocellus";
import type {
    ArenaArtefactDef,
    ArenaFeatures,
    BossAttackDef,
    EnemyDef,
    FightAbilityDef,
    FloorDef,
    FloorSkinDef,
    FloorTileRuleDef,
    LightingDef,
} from "./types";
import { createWardensFloor } from "./wardensFloor";

// The Archive's Heart as the game plays it (scaperune/maps/archiveHeart.ts is how it's built):
// its floor and the lower Archive under it, its lights, what the fight reads off it (the gates and
// the islands' artefacts), Ocellus's four phases, hard mode's Augmenter, and the Anchor. The design
// and how each step was built: docs/design/ocellus.md.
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
// Tiles south of him the player stands as his intro ends: on the platform, two in from its south
// rim, so the bridge can fall behind them
export const OCELLUS_START_DISTANCE = ARCHIVE_HEART.middle.y - ARCHIVE_HEART.platform.y0 - 2;

// The gates, a pair on each diagonal (rim and island), each its loc's tile and its mouth, the
// tile walked into, in world tiles. Dormant: what they do is the portals' step (design 11.1).
export const ARCHIVE_GATES = ARCHIVE_HEART.gates.map((pair) => ({
    corner: pair.corner,
    rim: { ...world(pair.rim), mouth: world(pair.rim.mouth) },
    island: { ...world(pair.island), mouth: world(pair.island.mouth) },
}));

// Each diagonal's signs, east and north
const CORNER_SIGNS: Record<ArchiveCorner, [number, number]> = {
    ne: [1, 1],
    nw: [-1, 1],
    se: [1, -1],
    sw: [-1, -1],
};
// A gate's mouth reaches this far either way along its face
const GATE_HALF = 0.75;

// Each pair of gates as portals (ArenaFeatures.gates): the rim's mouth where its tile meets the
// gate, facing back over the platform, and the island's where its tile meets its gate, facing
// into the island. Open from phase 2; shut while the island's floor is gone.
export const ARCHIVE_PORTALS: NonNullable<ArenaFeatures["gates"]> = ARCHIVE_GATES.map((gate) => {
    const [sx, sy] = CORNER_SIGNS[gate.corner];
    const d = Math.SQRT1_2;
    return {
        a: {
            x: gate.rim.mouth.x + 0.5 + sx * 0.5,
            y: gate.rim.mouth.y + 0.5 + sy * 0.5,
            nx: -sx * d,
            ny: -sy * d,
            half: GATE_HALF,
        },
        b: {
            x: gate.island.mouth.x + 0.5 - sx * 0.5,
            y: gate.island.mouth.y + 0.5 - sy * 0.5,
            nx: sx * d,
            ny: sy * d,
            half: GATE_HALF,
        },
        island: `island_${gate.corner}`,
        spotAnim: OCELLUS_SPOTS.rift,
        passSpotAnim: OCELLUS_SPOTS.riftOpen,
    };
});

// The islands' artefacts (the design's 8), one on each island's middle tile, its stand turned
// to face the island's gate: walked onto, its boon is yours for the rest of the fight; an island
// he takes first takes its artefact with it, healing him 3% (never past his phase's top)
const ARTEFACT_REACH = 0.9;
const artefactAt = (corner: ArchiveCorner) => {
    const island = ARCHIVE_HEART.islands[corner];
    return worldMiddle({ x: (island.x0 + island.x1) >> 1, y: (island.y0 + island.y1) >> 1 });
};
export const OCELLUS_ARTEFACTS: ArenaArtefactDef[] = [
    {
        id: "lantern",
        name: "Lantern",
        description:
            "Its light on the void: every warning of his lasts a quarter of a second longer.",
        locId: ARTEFACT_LOCS.lantern,
        iconObjId: ARTEFACT_ICONS.lantern,
        ...artefactAt("se"),
        group: "island_se",
        reach: ARTEFACT_REACH,
        rotation: 1,
        boon: { kind: "warn", seconds: 0.25 },
    },
    {
        id: "mask",
        name: "Mask",
        description: "The next hit that would kill you leaves you at 1 hitpoint, once.",
        locId: ARTEFACT_LOCS.mask,
        iconObjId: ARTEFACT_ICONS.mask,
        ...artefactAt("sw"),
        group: "island_sw",
        reach: ARTEFACT_REACH,
        rotation: 3,
        boon: { kind: "spare" },
    },
    {
        id: "fresnel_casing",
        name: "Fresnel casing",
        description: "Your next ten bolts hit three times as hard.",
        locId: ARTEFACT_LOCS.fresnelCasing,
        iconObjId: ARTEFACT_ICONS.fresnelCasing,
        ...artefactAt("nw"),
        group: "island_nw",
        reach: ARTEFACT_REACH,
        rotation: 3,
        boon: { kind: "shots", count: 10, times: 3 },
    },
    {
        id: "chainlinks",
        name: "Chainlinks",
        description: "The Anchor's chain reaches 2 tiles further, and binds him a second longer.",
        locId: ARTEFACT_LOCS.chainlinks,
        iconObjId: ARTEFACT_ICONS.chainlinks,
        ...artefactAt("ne"),
        group: "island_ne",
        reach: ARTEFACT_REACH,
        rotation: 1,
        boon: { kind: "chain", reach: 2, stun: 1 },
    },
];

// What the fight reads off it (BossIntroDef.atMiddle rises at the Heart, and the Blade stands
// there in phase 2), the gates, and the islands' artefacts (none on hard mode: he's read the
// islands before you came)
export const ARCHIVE_HEART_FEATURES: ArenaFeatures = {
    rise: ARCHIVE_HEART_MIDDLE,
    gates: ARCHIVE_PORTALS,
    artefacts: {
        list: OCELLUS_ARTEFACTS,
        heal: 0.03,
        shout: "The Archive is mine to read.",
        // The soul fragment's going back into you: Guthix's green, taken in
        takenSpotAnim: OCELLUS_SPOTS.soulRegain,
    },
};

// Seconds a tile his earth lands on shakes before it falls
const EARTH_FALL = 3;
// Seconds a stepping stone his Cleave shatters is gone
const STONES_BACK = 8;

// The Archive's Guthixian floor tile (TFA_FLOORKIT_GUTHIXIAN01_TILE01, FLOOR_SKINS.archiveTile),
// grey-green stone, and its colours, from dark to light (the cache's HSL: hue 16, saturation 1)
const TILE_COLOURS = [16536, 16540, 16545, 16549];
// The same, in the rose's purple (hue 50, saturation 2), a shade lighter
const ROSE_COLOURS = [51484, 51488, 51493, 51497];
// A shade darker, for a floor that isn't all one stone
const DARK_COLOURS = [16532, 16536, 16540, 16545];
const recolour = (to: number[]): [number, number][] => TILE_COLOURS.map((c, i) => [c, to[i]]);

// The ruins' pillar (TFA_PILLAR01)
const RUIN_PILLAR = 63200;

const SKIN = { tile: 0, dark: 1, rose: 2, heart: 3, stone: 4, bridge: 5, plain: 6, ruin: 7 };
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
    // The Archive's plainer tile (63224, 22 triangles), here and there among the others, as the
    // real floor has both
    { loc: COLLAPSE_IDS.tiles[1] },
    // A ruin: the Archive's pillar (TFA_PILLAR, 63200, 752 triangles), four tiles up and six down
    // into the void, on a tile of its own
    { loc: RUIN_PILLAR, under: SKIN.dark },
];

const chars = (...list: string[]) => ({ kind: "chars" as const, chars: list.join("") });

// Every tile, then what's special, then the groups the fight acts on (FloorActionDef): the Heart,
// each quadrant, seam and its stones, each island, and the bridge
const TILES: FloorTileRuleDef[] = [
    { skin: SKIN.tile, turn: "random" },
    { share: 0.3, skin: SKIN.dark },
    { share: 0.15, skin: SKIN.plain },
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
        // Shattered by his Cleave, a stone's back 8 s later (the floor's 10)
        {
            where: chars(ARCHIVE_CHARS.stone[s]),
            skin: SKIN.stone,
            group: `stones_${s}`,
            rebuild: STONES_BACK,
        },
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
        // and a ruin, a pillar on the quadrant's diagonal: it stops shots, his water and his
        // rifts' bolts, the Rending Charge's spoke and the Blade's hand (whoever's behind it is
        // in its shadow), and it stands when the floor round it goes
        { where: chars(ARCHIVE_CHARS.ruin[c]), skin: SKIN.ruin, type: "pillar", turn: 0 },
    ]),
    // The way in, which falls behind you as his intro ends, for good
    { where: chars(ARCHIVE_CHARS.bridge), skin: SKIN.bridge, group: "bridge", rebuild: 0 },
];

// The lower Archive (FloorDef.below): the roots of Guthix (ROOT_GUTHIXIAN01_LARGE01, 02, 300
// triangles each) and the fallen shelves (SHELF_ARCHIVE01_FALLEN01, 778): the shelves stood up
// are 1.9k, too many to scatter on a phone
const LOWER_ARCHIVE = { root: [62769, 62770], fallen: 62781 };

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
        // Its slabs' heights and the ramps between (scaperune/maps/archiveHeart.ts)
        levels: ARCHIVE_HEART.levels,
        pillarsStopBullets: true,
        skins: SKINS,
        tiles: TILES,
        seed: 6120,
        glow: VOID_LIGHT,
        // The lower Archive far down through the holes (the design's 11.12): the roots of Guthix
        // and fallen shelves, dim in the void's purple, one to every 5 by 5 of floor and only
        // near a hole, so whole the floor costs nothing (no pillars or wall: under is the
        // Wardens')
        under: undefined,
        below: {
            locs: [LOWER_ARCHIVE.root[0], LOWER_ARCHIVE.root[1], LOWER_ARCHIVE.fallen],
            every: 5,
            depth: [3, 6],
            tint: 0x7a5aa8,
            // seen past the rim from the start, not only through holes
            round: 4,
        },
        // Rubble adrift in the void round it: the gap's rocks (62686 to 62690, 107 to 129
        // triangles), 2.5 to 8 tiles down, dim
        drift: {
            locs: COLLAPSE_IDS.jumpPlatforms,
            every: 4,
            reach: 6,
            depth: [2.5, 8],
            scale: [0.7, 1.6],
            tint: 0x6e6690,
        },
        // A tile his earth cracks shakes 3 s before it goes (a cracked one, half that), and falls
        // back into place 10 s after
        drop: { ...wardens.drop, warn: EARTH_FALL },
        rebuild: { after: 10 },
        // It breaks up as the real Archive's does (docs/design/ocellus.md, 5; the pieces looked
        // at in the game: plans' collapse-findings.md): blocks of 5 by 5 from the Heart's corner,
        // each crack across it as it shakes, the void's purple cracks bursting over it (TFA_OCELLUS_
        // ARENA_COLLAPSE, its longer rays when much goes at once), the rubble kicking up and the
        // debris falling as it goes
        collapse: {
            size: 5,
            origin: world({ x: ARCHIVE_HEART.heart.x0, y: ARCHIVE_HEART.heart.y0 }),
            least: 6,
            cracks: COLLAPSE_IDS.cracks,
            bursts: [COLLAPSE_IDS.chunks[0]],
            bigBursts: [COLLAPSE_IDS.chunks[1], COLLAPSE_IDS.chunks[2]],
            big: 60,
            rubble: COLLAPSE_IDS.chunkHeavy,
            debris: [COLLAPSE_IDS.debris[1]],
            near: 12,
            most: 4,
        },
        // Nothing moves it but Ocellus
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

// ---- Ocellus, phase 1: the Keeper (the design's 7.1) ----
//
// He keeps the Archive from the Heart and the rim: earth thrown at the tile you stood on, which
// cracks and falls; water fast and straight at you, which pushes; a step round the rim to its far
// side; and the Rending Charge from the Heart, down the rose's spokes, which cracks the tiles on
// them and drops the ones it's cracked before. A charge that catches no one leaves him spent, his
// guard down: the Anchor's moment. Every warning leaves a person's reaction (a quarter of a
// second) over the step it asks for (the design's 7.5, Ocellus.test.ts).

// The Archivist's 50 hitpoints are the design's scale (OCELLUS_HITS): its damage numbers as they are
const EARTH_DAMAGE = 5;
const WATER_DAMAGE = 4;
const CHARGE_DAMAGE = 9;
// His guard down after a charge that caught no one, and how much more he takes meanwhile
const EXPENDED = 2;
const GUARD_DAMAGE = 2;
// A spoke's half width (1.6 across), and how far out it could run (the floor's edge stops it)
const SPOKE_HALF = 0.8;
const SPOKE_REACH = 16;
// Tiles from the Heart's middle he steps to round the rim (the rim's 13.5 out, his radius 1.5)
const RIM = 10.5;

// Earth: his orange bolt thrown at where you stood, seen in flight the whole of its warning, and
// the tile it lands on cracks and falls 3 s later (EARTH_FALL), back 10 s after. 1.3 round the
// spot: 1.65 to be clear of it from its middle, 0.41 s at the Archivist's 4 tiles a second.
const EARTH: BossAttackDef = {
    name: "Earth",
    kind: "blast",
    damage: EARTH_DAMAGE,
    windup: 0.9,
    cooldown: 0,
    range: 999,
    weight: 4,
    phases: [1, 2],
    seq: OCELLUS_SEQS.projectile,
    windupSpotAnim: OCELLUS_SPOTS.earthCast,
    spotAnim: OCELLUS_SPOTS.earth,
    flight: 0.9,
    impactSpotAnim: OCELLUS_SPOTS.earthImpact,
    radius: 1.3,
    floor: { kind: "dropUnder" },
    floorAt: "landing",
    impact: { shake: 0.15 },
};

// Water: his blue bolt, fast and straight along where you stood as he began (a wave's line,
// shown), through to the rim. 0.4 round it: a sidestep of 0.75, 0.19 s. Whoever it hits is
// pushed a tile and a half on, off a cracked tile or onto one.
const WATER: BossAttackDef = {
    name: "Water",
    kind: "projectile",
    damage: WATER_DAMAGE,
    windup: 0.7,
    cooldown: 1.5,
    range: 999,
    weight: 3,
    seq: OCELLUS_SEQS.projectile,
    windupSpotAnim: OCELLUS_SPOTS.waterCast,
    spotAnim: OCELLUS_SPOTS.water,
    // Three times its size: twice was still a speck from the game's camera
    projectileScale: 3,
    impactSpotAnim: OCELLUS_SPOTS.waterImpact,
    speed: 16,
    radius: 0.4,
    phases: [1],
    wave: { reach: 30 },
    push: { distance: 1.5, seconds: 0.25 },
};

// Keeper's Step: gone in a flash and back on the rim, as far round from where he was as he can
// be while 6 to 13 tiles from you (the rim's far side from you would be off the screen), turned to
// you. Nothing to dodge; somewhere to look.
const KEEPERS_STEP: BossAttackDef = {
    name: "Keeper's Step",
    kind: "teleport",
    damage: 0,
    windup: 0.8,
    cooldown: 6,
    range: 999,
    weight: 1.5,
    phases: [1, 2],
    seq: OCELLUS_SEQS.teleportOut,
    windupSound: OCELLUS_SOUNDS.teleport,
    castSpotAnim: OCELLUS_SPOTS.teleportOut,
    impactSpotAnim: OCELLUS_SPOTS.teleportIn,
    rim: { distance: RIM, near: 6, far: 13, arriveSeq: OCELLUS_SEQS.teleportIn },
};

// The Rending Charge: back to the Heart (his step there, out and in), the charge gathering on him,
// and four of the rose's spokes lit from him to the rim, straight or diagonal, 1.6 wide. From a
// spoke's middle it's 0.8 and the Archivist's 0.35 to be off it, 0.29 s, against 1.3 s (more as
// he steps back first). Their tiles crack as it lands; ones it's cracked before fall. Caught by
// none, he's spent: his guard down, twice the damage.
const SPOKES = { radius: SPOKE_HALF, spotAnim: OCELLUS_SPOTS.crack, rends: true };
const RENDING_CHARGE: BossAttackDef = {
    name: "Rending Charge",
    kind: "ground",
    damage: CHARGE_DAMAGE,
    windup: 1.3,
    cooldown: 7,
    range: 999,
    weight: 1,
    phases: [1],
    toMiddle: true,
    whileHp: { above: 0.85 },
    seq: OCELLUS_SEQS.charge,
    windupSpotAnim: OCELLUS_SPOTS.charge,
    windupSound: OCELLUS_SOUNDS.charge,
    sound: OCELLUS_SOUNDS.chargeLands,
    message: "Stand between the spokes, three tiles or more from him!",
    ground: {
        ...SPOKES,
        spots: [{ shape: "spokes", count: 4, offset: 0, length: SPOKE_REACH }],
    },
    opens: EXPENDED,
    missSeq: OCELLUS_SEQS.expend,
    impact: { shake: 0.35 },
};
const RENDING_CHARGE_DIAGONAL: BossAttackDef = {
    ...RENDING_CHARGE,
    name: "Rending Charge (diagonal)",
    message: undefined,
    // The straight crack, turned down each spoke (the cache's diagonal one, 4248, is the same
    // crack turned a further eighth, so it'd lie across them)
    ground: {
        ...SPOKES,
        spots: [{ shape: "spokes", count: 4, offset: 45, length: SPOKE_REACH }],
    },
};
// From 85%, a pair: straight, then the diagonals 0.6 s later, both shown from the start. The
// pockets between are narrow near him (wide enough from 3 tiles out)
const RENDING_CHARGES: BossAttackDef = {
    ...RENDING_CHARGE,
    name: "Rending Charges",
    weight: 2,
    whileHp: { below: 0.85 },
    message: "Two charges: straight, then diagonal!",
    ground: {
        ...SPOKES,
        spots: [
            { shape: "spokes", count: 4, offset: 0, length: SPOKE_REACH },
            { shape: "spokes", count: 4, offset: 45, length: SPOKE_REACH, then: 0.6 },
        ],
    },
};

// The seal: as his intro ends, the bridge in falls away behind you (his opener, the floor's alone)
const SEAL: BossAttackDef = {
    name: "The seal",
    kind: "ground",
    damage: 0,
    windup: 0.2,
    cooldown: 0,
    range: 999,
    weight: 0,
    phases: [],
    floor: { kind: "drop", group: "bridge" },
    ground: { spots: [], radius: 0 },
};

// ---- Phase 2: the Blade (the design's 7.2) ----
//
// He's reached into the Heart and the Blade's come up out of it, but he can't lift it. It stands
// there with its hand turning about it, cutting the platform in a line he needn't aim; he goes on
// round the rim (Keeper's Step), opening rifts behind you that his bolts come out of, and the Blade
// discharges a ring out across the floor. His volleys and your bolts charge the Blade, and full,
// it throws him off. The gates to the islands are open: across the gap, out of the hand's reach,
// but he devours an island you stay on.

const HAND_DAMAGE = 7;
const RIFT_DAMAGE = 6;
const DISCHARGE_DAMAGE = 6;
// The Heart's half width: the hand and the ring start at its edge, off the Blade
const HEART_EDGE = 2.5;
// Where the hand reaches (the platform's diagonal faces are 13.4 out)
const HAND_REACH = 14;
// Phase 2's tempo (its phase's): a pattern's windup is times it, and the rift's is to be 1.2 s
const BLADE_TEMPO = 0.9;

// The Hand: a line from the Heart's edge to the rim, turning 31 degrees a second all the time, 1.2
// across (the design's 50 was hit three to nine times a fight by the careful bot, and at 40 it was
// where the reacting bot died most). Its notch, 1.8 long, goes in and out between 5 and 10 tiles
// over 8 s: stood in it as the hand comes, it passes over you. Near the Heart its middle moves
// slower than you (7.4 tiles out, it's at your 4 tiles a second), so you can keep ahead of it
// there, or stand inside its start by the Blade; at the rim (7.3 a second) it can't be outrun,
// only crossed by its notch, or left by a gate.
const THE_HAND: BossAttackDef = {
    name: "The Hand",
    kind: "ground",
    damage: HAND_DAMAGE,
    windup: 0,
    cooldown: 0,
    range: 999,
    weight: 0,
    phases: [],
    ground: { spots: [], radius: 0 },
    hand: {
        from: HEART_EDGE,
        reach: HAND_REACH,
        width: 1.2,
        turn: 31,
        interval: 1,
        notch: { width: 1.8, near: 5, far: 10, period: 8 },
    },
};

// Rift Volley: a rift opens behind him, turned to him, and its twin 5 to 6 tiles from you, behind
// you and off to the Blade's side (115 to 135 degrees round from him: straight behind you it'd be
// off the bottom of the screen, the camera leaning to him), turned to you; 1.2 s on, five of his
// bolts come out of the twin at you, a quarter of a second apart, each aimed afresh, 0.4 round.
// Keep moving across them (a sidestep of 0.75, 0.19 s). With the Blade at your back on that side,
// between you and the twin, they stop on it and charge it three times what a bolt of yours does.
// The rift stays 4 s after: your bolts fired into the twin from in front of it come out by him,
// behind his guard, for half as much again.
const RIFT_VOLLEY: BossAttackDef = {
    name: "Rift Volley",
    kind: "pattern",
    damage: RIFT_DAMAGE,
    windup: 1.2 / BLADE_TEMPO,
    cooldown: 4.5,
    range: 999,
    weight: 3,
    phases: [2],
    spotAnim: OCELLUS_SPOTS.riftBolt,
    pattern: {
        shape: "spread",
        count: 1,
        volleys: 5,
        interval: 0.25,
        speed: 11,
        range: 20,
        radius: 0.4,
        track: true,
        arc: 0,
        origin: "rift",
        bright: 0.4,
    },
    rift: {
        near: 2.4,
        behind: [5, 6],
        turn: [115, 135],
        seconds: 4,
        half: 0.9,
        behindDamage: 1.5,
        spotAnim: OCELLUS_SPOTS.rift,
        openSpotAnim: OCELLUS_SPOTS.riftOpen,
        closeSpotAnim: OCELLUS_SPOTS.riftClose,
        // The gates' orange portal, his rifts' purple
        tint: 0xb468ff,
    },
    message: "Keep moving across his bolts, then shoot back into the rift behind you!",
};

// Discharge: the Blade pulses for 1 s and a ring goes out from it, 1 thick, 6 tiles a second, to
// past the rim, with four gaps 30 degrees wide: one where each hand will be as it goes and the
// rest evenly round. Its way and its gaps are shown from the start. In a gap, or on an island,
// it passes you by.
const DISCHARGE: BossAttackDef = {
    name: "Discharge",
    kind: "ground",
    damage: DISCHARGE_DAMAGE,
    windup: 1,
    cooldown: 5,
    range: 999,
    weight: 2,
    phases: [2],
    spotAnim: OCELLUS_SPOTS.discharge,
    ground: { spots: [], radius: 0 },
    discharge: { from: 1.1, to: HAND_REACH + 0.5, speed: 6, width: 1, gaps: 4, gapWidth: 30 },
    message: "The Blade's ring: get into one of its gaps!",
    impact: { shake: 0.2 },
};

// ---- Phase 3: Unbound (the design's 7.3) ----
//
// The Blade answers him at last: a root arm grows from his shoulder, he takes it, and its first
// swing drops the seams. Four quadrants on their own now, crossed by the stepping stones and the
// Heart, and two islands gone. He walks after you, slashing close and cleaving the floor further
// out; he unleashes the quadrant you're on (leave it, or anchor it); he tears half your hitpoints
// out and flings them across the gaps; and every 20 s he throws a void entity onto a quadrant
// you're not on.

const QUADRANTS = CORNERS.map((c) => `quadrant_${c}`);
const ISLANDS = CORNERS.map((c) => `island_${c}`);
const SLASH_DAMAGE = 9;
const CLEAVE_DAMAGE = 12;
// Unleash's own hit, on top of the floor's as it goes (its drop.damage, a share of 50): about the
// design's 18 in all
const UNLEASH_DAMAGE = 11;
const VOID_BOLT_DAMAGE = 6;
const RIFT_BURST_DAMAGE = 10;
// His walk with the Blade, tiles a second (the Archivist's 4)
const UNBOUND_WALK = 3;
// Phase 3's tempo
const UNBOUND_TEMPO = 0.85;

// Shadow Slash: the Blade drawn back (held on its first frame till it's due, strikeAt), a wedge
// 100 degrees across, 3.2 out from his middle. From 2 tiles out, 1.55 to be clear (0.39 s) against
// 0.8. It leaves three void cracks across the wedge, 2 a half second to whoever stands in one, 4 s.
const SHADOW_SLASH: BossAttackDef = {
    name: "Shadow Slash",
    kind: "swing",
    damage: SLASH_DAMAGE,
    windup: 0.8,
    cooldown: 1.5,
    range: 4.5,
    weight: 4,
    phases: [3],
    seq: OCELLUS_SEQS.slash,
    sound: OCELLUS_SOUNDS.slash,
    strikeAt: 0.4,
    radius: 3.2,
    cone: (100 * Math.PI) / 180,
    coneAlpha: 1,
    impactSpotAnim: OCELLUS_SPOTS.shadowSlashSmall,
    scars: {
        count: 3,
        distance: 2.2,
        radius: 0.7,
        seconds: 4,
        interval: 0.5,
        damage: 2,
        spotAnim: OCELLUS_SPOTS.slashCracks,
    },
    impact: { shake: 0.2 },
};

// Cleave: the Blade raised high, and its lightning out along the floor, a strip 2 wide and 9 long.
// From its middle, 1.35 to be off it (0.34 s) against 1.0. It shatters the stepping stones it
// crosses (back 8 s later, STONES_BACK). Missed, his guard's down 2 s.
const CLEAVE: BossAttackDef = {
    name: "Cleave",
    kind: "swing",
    damage: CLEAVE_DAMAGE,
    windup: 1,
    cooldown: 4,
    range: 9,
    weight: 2.5,
    phases: [3],
    seq: OCELLUS_SEQS.superiorSlash,
    sound: OCELLUS_SOUNDS.cleave,
    strikeAt: 0.5,
    line: { width: 2, length: 9 },
    shatters: "stones",
    opens: EXPENDED,
    impact: {
        trail: { spotAnim: OCELLUS_SPOTS.cleaveLightning, fit: 1.2 },
        shake: 0.3,
    },
    message: "Off his Cleave's line! Missed, his guard's down.",
};

// A void bolt: his Blade's magic, fast and straight along where you stood as he began, the line
// shown; something to step for when he can't reach (phases 3 and 4's filler). A sidestep of 0.8,
// 0.2 s, against 0.8.
const VOID_BOLT: BossAttackDef = {
    name: "Void Bolt",
    kind: "projectile",
    damage: VOID_BOLT_DAMAGE,
    windup: 0.8,
    cooldown: 1.5,
    range: 999,
    minRange: 4,
    weight: 2,
    phases: [3, 4],
    seq: OCELLUS_SEQS.unboundProjectile,
    windupSpotAnim: OCELLUS_SPOTS.magicCast,
    spotAnim: OCELLUS_SPOTS.magicBolt,
    impactSpotAnim: OCELLUS_SPOTS.magicImpact,
    speed: 16,
    radius: 0.45,
    wave: { reach: 30 },
};

// Unleash: he rises, and the quadrant you're on lights up end to end (the floor's bold warning:
// the real room's unleash glow, 4317-4320, is its diagonal wedge, not our quadrants, and 2.8k
// triangles) and shakes for 3 s, then falls
// for the rest of the fight (with any stones it leaves cut off). At most 6 tiles to a stone, the
// Heart or its gate: 1.5 s. An anchor thrown on it meanwhile (or standing there as it began)
// holds it: it cracks and stays. Twice a phase at most, never while only two stand. Slow to come
// down after: his guard's down 2 s.
const UNLEASH: BossAttackDef = {
    name: "Unleash",
    kind: "ground",
    damage: UNLEASH_DAMAGE,
    windup: 3,
    cooldown: 16,
    range: 999,
    weight: 1.5,
    phases: [3],
    whileHp: { below: 0.48 },
    seq: OCELLUS_SEQS.unleashIn,
    windupSpotAnim: OCELLUS_SPOTS.unleash,
    windupSound: OCELLUS_SOUNDS.unleash,
    sound: OCELLUS_SOUNDS.unleashLands,
    ground: { spots: [], radius: 0 },
    unleash: {
        groups: QUADRANTS,
        keep: 2,
        most: 2,
        outSeq: OCELLUS_SEQS.unleashOut,
        anchoredMessage: "The Anchor holds the quadrant!",
    },
    opens: EXPENDED,
    shout: "Nothing will remain!",
    message: "He's unleashing the quadrant you're on: leave it, or anchor it!",
    impact: { shake: 0.6 },
};

// Soul Siphon: his hand out, and half your hitpoints torn out as a fragment, flung to the floor
// farthest from you (often across a gap, or onto an island through its gate). It drifts back to
// him at a tile and a half a second: fetch it for half of what it held back; reaching him, he
// heals ten times what it held. It can't be dodged, and never takes the last hitpoint.
const SOUL_SIPHON: BossAttackDef = {
    name: "Soul Siphon",
    kind: "mark",
    damage: 0,
    windup: 1,
    cooldown: 12,
    range: 999,
    weight: 1.5,
    phases: [3, 4],
    seq: OCELLUS_SEQS.soulStart,
    siphon: {
        share: 0.5,
        back: 0.5,
        groups: [...QUADRANTS, ...ISLANDS, "stones", "seams", "heart"],
        flight: 1,
        drift: 1.5,
        heal: 10,
        reach: 0.8,
        spotAnim: OCELLUS_SPOTS.soulIdle,
        flightSpotAnim: OCELLUS_SPOTS.soulSpawn,
        pickupSpotAnim: OCELLUS_SPOTS.soulRegain,
        bossSpotAnim: OCELLUS_SPOTS.soulToHim,
        message: "Your soul's torn out! Fetch it back before it drifts to him.",
    },
    shout: "Your soul is mine to read.",
};

// The void entities, one every 20 s, thrown onto a quadrant you're not on: a Rift that bursts 3
// tiles round 8 s after it lands (shoot it down first), and a Siphon whose beam heals him (stand
// across it to take it yourself, or shoot it)
const VOID_ENTITY = {
    kind: "summon" as const,
    damage: 0,
    windup: 0.8,
    cooldown: 20,
    range: 999,
    weight: 3,
    phases: [3],
    seq: OCELLUS_SEQS.unboundProjectile,
    castSpotAnim: OCELLUS_SPOTS.voidDrop,
    spaced: { group: "void", seconds: 20 },
};
const VOID_RIFT: BossAttackDef = {
    ...VOID_ENTITY,
    name: "Void Rift",
    summon: {
        enemyId: "ocellus_void_rift",
        count: 1,
        thrown: { seconds: 1, onGroups: QUADRANTS },
    },
    message: "A Void Rift: shoot it down before it bursts!",
};
const VOID_SIPHON: BossAttackDef = {
    ...VOID_ENTITY,
    name: "Void Siphon",
    summon: {
        enemyId: "ocellus_void_siphon",
        count: 1,
        thrown: { seconds: 1, onGroups: QUADRANTS },
    },
    message: "A Void Siphon heals him: stand in its beam, or shoot it!",
};

// Hard mode's own (the design's 9): the Void Augmenter, thrown as the others are; while it's up
// his attacks come 15% quicker. Shoot it down.
const VOID_AUGMENTER: BossAttackDef = {
    ...VOID_ENTITY,
    name: "Void Augmenter",
    hard: true,
    summon: {
        enemyId: "ocellus_void_augmenter",
        count: 1,
        thrown: { seconds: 1, onGroups: QUADRANTS },
    },
    message: "A Void Augmenter quickens him: shoot it down!",
};

// ---- Phase 4: Ascension (the design's 7.4) ----
//
// "Run." Everything but the Heart and the rings round it falls from the rim in, and he rises
// over the Heart, out of reach but for a quarter of every hit. Every 12 s the void takes the outer
// ring of what's left; your Anchor thrown near the point under him drags him down (4 s, guard
// down) and the ring last taken comes back. When the Heart goes, he's ascended. Meanwhile his
// chains crash on your tile, and the Blade's beam runs from under him through you.

const CHAIN_DAMAGE = 8;
const BEAM_DAMAGE = 16;

// Void Chains: a chain circles over your tile and crashes, six times, 1.2 s apart, 0.7 round the
// tile's middle. A step of a tile (1.05 from its middle, 0.26 s) against 1.2. Each crash cracks
// its tile, and a cracked one falls.
const VOID_CHAINS: BossAttackDef = {
    name: "Void Chains",
    kind: "ground",
    damage: CHAIN_DAMAGE,
    windup: 1.2,
    cooldown: 6,
    range: 999,
    weight: 3,
    phases: [4],
    seq: OCELLUS_SEQS.unboundIdleHigh,
    chain: { times: 5, windup: 1.2 },
    sound: OCELLUS_SOUNDS.chainCrash,
    // and the Beam straight after the last crash: two things to read at once
    follow: { attack: "The Beam", delay: 0.2 },
    impactSpotAnim: OCELLUS_SPOTS.chainCrash,
    ground: {
        spots: [{ shape: "tile" }],
        radius: 0.8,
        spotAnim: OCELLUS_SPOTS.chainMark,
        rends: true,
    },
    message: "His chains crash on your tile: a step each time!",
};

// The Beam: he points the Blade down at you, and a strip 1.6 wide runs from under him through
// you to the edge. 1.15 to be off it (0.29 s) against 1.2.
const THE_BEAM: BossAttackDef = {
    name: "The Beam",
    kind: "swing",
    damage: BEAM_DAMAGE,
    windup: 1.2,
    cooldown: 3,
    range: 999,
    weight: 2,
    phases: [4],
    seq: OCELLUS_SEQS.unboundProjectile,
    windupSpotAnim: OCELLUS_SPOTS.magicCast,
    line: { width: 2, length: 16 },
    sound: OCELLUS_SOUNDS.beam,
    impact: {
        trail: { spotAnim: OCELLUS_SPOTS.magicImpact, fit: 0.8 },
        shake: 0.3,
    },
    message: "Off the Blade's beam!",
};

const ATTACKS: BossAttackDef[] = [
    EARTH,
    WATER,
    KEEPERS_STEP,
    RENDING_CHARGE,
    RENDING_CHARGE_DIAGONAL,
    RENDING_CHARGES,
    SEAL,
    THE_HAND,
    RIFT_VOLLEY,
    DISCHARGE,
    SHADOW_SLASH,
    CLEAVE,
    VOID_BOLT,
    UNLEASH,
    SOUL_SIPHON,
    VOID_RIFT,
    VOID_SIPHON,
    VOID_AUGMENTER,
    VOID_CHAINS,
    THE_BEAM,
];

// The Anchor (MapDef.fight.ability): the Guthixian anchor thrown down where you stand, every 10 s,
// for 6. No tile within 2 of it falls while it stands (it cracks), and Ocellus within 4 of it as it
// lands (5 while his guard's down) is caught by its chain: stunned 2.5 s, his guard down, then not
// stunned again for 8 s (BossDef.guard stunGrace), only his guard dropped.
export const OCELLUS_ANCHOR: FightAbilityDef = {
    id: "anchor",
    name: "Anchor",
    damage: 0,
    reach: 4,
    openReach: 5,
    cooldown: 10,
    iconObjId: ANCHOR_ICON,
    // Bent down to set it in the floor (the bury's), with his expend's crash as it lands
    playerSeq: ANCHOR_SEQ,
    sound: OCELLUS_SOUNDS.anchor,
    guide: true,
    guideText: [
        "The Anchor holds the floor round it, and binds Ocellus if he's close.",
        "to throw it where you stand.",
    ],
    anchor: {
        locId: ANCHOR_LOC,
        seconds: 6,
        hold: 2,
        stun: 2.5,
        chainSpotAnim: OCELLUS_SPOTS.entangleLoop,
        land: { spots: [{ spotAnim: 2699, fit: 1.5 }], shake: 0.25 },
    },
};

// Ocellus (16674), the Keeper, on the Heart: four phases by his hitpoints (the design's 7), a full
// bar each, a pause at each threshold (2.4 s, or the phase's own), each a little quicker. His
// hitpoints are set by the GOD=1 bot's whole fight (the design's 9).
export const OCELLUS_HITPOINTS = 31000;
export const OCELLUS_BLADE_ID = "ocellus_blade";

// The Blade's charge (EnemyDef.charge): your bolts give what they'd have hit for, his rift bolts
// that stop on it three times a bolt of yours (the crossbows' about 35 with the shop's every
// upgrade). Full, it throws him off: stunned 4 s, guard down, and 6% of his hitpoints. About two a
// phase played well.
const BLADE_FULL = 1500;
const BLADE_BULLET = 105;

// His forms (EnemyDef.looks): the Keeper, then reaching for the Blade, each with what it plays
const KEEPER_SEQS = [
    OCELLUS_SEQS.keeperIdle,
    OCELLUS_SEQS.keeperWalk,
    OCELLUS_SEQS.projectile,
    OCELLUS_SEQS.charge,
    OCELLUS_SEQS.expend,
    OCELLUS_SEQS.teleportOut,
    OCELLUS_SEQS.teleportIn,
    OCELLUS_SEQS.transformation,
    OCELLUS_SEQS.death,
];
const REACHING_SEQS = [
    OCELLUS_SEQS.reachToUnbound,
    OCELLUS_SEQS.reachingIdle,
    OCELLUS_SEQS.reachingTransform,
    OCELLUS_SEQS.projectile,
    OCELLUS_SEQS.teleportOut,
    OCELLUS_SEQS.teleportIn,
    OCELLUS_SEQS.expend,
    OCELLUS_SEQS.death,
];
const UNBOUND_SEQS = [
    OCELLUS_SEQS.unboundIdle,
    OCELLUS_SEQS.unboundIdleHigh,
    OCELLUS_SEQS.unboundWalk,
    OCELLUS_SEQS.unboundTransform,
    OCELLUS_SEQS.slash,
    OCELLUS_SEQS.superiorSlash,
    OCELLUS_SEQS.unboundProjectile,
    OCELLUS_SEQS.soulStart,
    OCELLUS_SEQS.unleashIn,
    OCELLUS_SEQS.unleashOut,
    OCELLUS_SEQS.death,
];

// The floor's rings in phase 4 (BossPhasesDef rings): the disc 5.5 out from the Heart's middle,
// then a ring a tile wide at a time, every 12 s, and last the Heart. Nothing done, it's gone in
// 48 s.
const RING_RADII = [5.5, 4.5, 3.5, 0];

// An island stayed on 6 s starts to go, its shelves shedding debris, and goes 3 s later (the
// design's 8): the gates are a way across, not somewhere to hide
const ISLANDS_DEVOURED = {
    groups: CORNERS.map((c) => `island_${c}`),
    after: 6,
    warn: EARTH_FALL,
    spotAnim: OCELLUS_SPOTS.debris,
    message: "He devours an island you stay on: don't linger!",
};

export const OCELLUS_ENEMIES: EnemyDef[] = [
    {
        id: OCELLUS_ID,
        name: "Ocellus",
        npcId: OCELLUS_NPCS.keeper,
        idleSeq: OCELLUS_SEQS.keeperIdle,
        walkSeq: OCELLUS_SEQS.keeperWalk,
        attackSeq: OCELLUS_SEQS.projectile,
        deathSeq: OCELLUS_SEQS.death,
        hp: OCELLUS_HITPOINTS,
        damage: 0,
        looks: [OCELLUS_NPCS.keeper, OCELLUS_NPCS.reaching, OCELLUS_NPCS.unbound],
        lookSeqs: [KEEPER_SEQS, REACHING_SEQS, UNBOUND_SEQS],
        // He keeps to the Heart and the rim, by his steps, till he takes up the Blade (phase 3's
        // walk)
        speed: 0,
        radius: 1.5,
        xp: 0,
        knockbackResist: 1,
        solid: true,
        sounds: { attack: -1, hit: -1, death: OCELLUS_SOUNDS.death },
        spawnMessage: "Ocellus awaits.",
        boss: {
            attackInterval: 1.2,
            attacks: ATTACKS,
            enrage: { message: "" },
            // His death plays out (14872), the Blade falling into the Heart, and the floor comes
            // back from the Heart out: the Archive kept
            fallSeconds: 6,
            fallRebuild: 4.5,
            fallSpotAnims: [OCELLUS_SPOTS.death, OCELLUS_SPOTS.swordDrop],
            // Never leashed (his spells reach the whole platform): its jump is his step back to
            // the Heart for a charge (toMiddle), out and in
            leash: {
                distance: 999,
                keep: 0,
                jump: {
                    downSeq: OCELLUS_SEQS.teleportOut,
                    upSeq: OCELLUS_SEQS.teleportIn,
                    seconds: 0.5,
                    land: { spots: [{ spotAnim: OCELLUS_SPOTS.teleportIn, fit: 2.5 }] },
                    landAt: 0,
                },
            },
            look: {
                title: "#9cf08a",
                subtitle: "#c9b0ff",
                edge: null,
                vignette: null,
                // Leaning further than most: he stands off, round the rim
                lean: { share: 0.45, max: 5, phone: 3.5 },
                dark: [8, 4, 18],
            },
            // The Hooded Figure on the Heart (16672: his own model) becomes him as you come in
            intro: {
                seconds: 5,
                riseAt: 0.2,
                seq: OCELLUS_SEQS.transformation,
                // A Hooded Figure on the Heart (16672: his own model), until he changes
                before: { title: "Hooded Figure", until: 2.4 },
                title: "Ocellus",
                subtitle: "The Archive's Heart",
                distance: OCELLUS_START_DISTANCE,
                alone: true,
                atMiddle: true,
                holds: true,
                faces: true,
                // The camera on him as he changes, and back to you as the bridge goes
                pan: { from: 3.4, over: 1.4 },
            },
            guard: {
                damage: GUARD_DAMAGE,
                stun: 2.5,
                // The stars of a stunned head, over his
                stunSpotAnim: 80,
                stunHeight: 4.5,
                stunGrace: 8,
                resistShout: "You cannot hold me!",
            },
            phases: {
                phases: [
                    {
                        until: 0.75,
                        status: "The Keeper",
                        opener: "The seal",
                        look: {
                            variant: 0,
                            idleSeq: OCELLUS_SEQS.keeperIdle,
                            walkSeq: OCELLUS_SEQS.keeperWalk,
                        },
                    },
                    // He reaches into the Heart, and the Blade comes up out of it; the gates light
                    {
                        until: 0.5,
                        status: "The Blade",
                        tempo: BLADE_TEMPO,
                        look: { variant: 1, idleSeq: OCELLUS_SEQS.reachingIdle },
                        threshold: {
                            seconds: 3.6,
                            seq: OCELLUS_SEQS.reachingTransform,
                            shout: "The Blade is mine to take!",
                            sound: OCELLUS_SOUNDS.reach,
                            spotAnim: OCELLUS_SPOTS.reachTransform,
                            impact: { shake: 0.4 },
                        },
                        gates: true,
                        stands: OCELLUS_BLADE_ID,
                        hands: [
                            { attack: "The Hand" },
                            { attack: "The Hand", turn: 180, below: 0.63 },
                        ],
                        devours: ISLANDS_DEVOURED,
                    },
                    // The Sundering: the root arm grows, he takes up the Blade, and its first
                    // swing drops the seams (they shake from 1.6 s and fall as he changes); two
                    // islands go with them. He walks after you from now.
                    {
                        until: 0.14,
                        status: "Unbound",
                        tempo: UNBOUND_TEMPO,
                        // Ascension from here, as in OSRS: he takes up the Blade
                        music: "Ascension",
                        // The room darker as the floor goes (the void's light from the holes)
                        light: 0.62,
                        walk: UNBOUND_WALK,
                        look: {
                            variant: 2,
                            idleSeq: OCELLUS_SEQS.unboundIdle,
                            walkSeq: OCELLUS_SEQS.unboundWalk,
                        },
                        threshold: {
                            seconds: 7.4,
                            seq: OCELLUS_SEQS.reachToUnbound,
                            form: 4.6,
                            formSeq: OCELLUS_SEQS.unboundTransform,
                            shout: "At last, it answers me!",
                            sound: OCELLUS_SOUNDS.arm,
                            spotAnim: OCELLUS_SPOTS.armGlow,
                            impact: { shake: 0.5 },
                            floor: [{ kind: "drop", group: "seams", forever: true, delay: 1.6 }],
                            devour: { count: 2, delay: 1.6 },
                        },
                        gates: true,
                        devours: ISLANDS_DEVOURED,
                    },
                    // Obliteration: "Run." All but the Heart's disc falls from the rim in, and he
                    // rises over it; the void's rings from then
                    {
                        status: "Ascension",
                        tempo: 0.8,
                        light: 0.5,
                        walk: 0,
                        look: { variant: 2, idleSeq: OCELLUS_SEQS.unboundIdleHigh },
                        threshold: {
                            seconds: 4.5,
                            seq: OCELLUS_SEQS.unleashIn,
                            shout: "Run.",
                            sound: OCELLUS_SOUNDS.unleash,
                            spotAnim: OCELLUS_SPOTS.unleash,
                            impact: { shake: 0.7 },
                        },
                        rings: {
                            radii: RING_RADII,
                            every: 12,
                            warn: 3,
                            obliterate: 5,
                            keepLost: QUADRANTS,
                            cause: "ascension",
                            // A ring every 10 s on hard mode
                            hardEvery: 10,
                            spotAnim: OCELLUS_SPOTS.debris,
                            message: "The Heart's going! Drag him down!",
                            // The void eats the lowest of the disc first: its south half before
                            // its north, and the Heart's dais last
                            byHeight: 1,
                        },
                        lift: {
                            height: 2.5,
                            share: 0.2,
                            reach: 5,
                            seconds: 4,
                            message: "Dragged down! The void gives back a ring.",
                            shout: "No!",
                            spotAnim: OCELLUS_SPOTS.entangle,
                        },
                    },
                ],
                threshold: {
                    seconds: 2.4,
                    seq: OCELLUS_SEQS.expend,
                    shout: "I will take His place!",
                },
                // The bridge and the islands are off the platform's square
                confine: false,
                barPerPhase: true,
                shieldMessage: "",
                blastMessage: "",
            },
        },
    },
    // The Blade (16683), standing in the Heart through phase 2: it can't be hurt, only charged
    {
        id: OCELLUS_BLADE_ID,
        name: "The Blade",
        npcId: OCELLUS_NPCS.blade,
        // Its npc's idle (14946) is the Blade's fall at his death: played, it lies on the floor.
        // Unanimated, it stands, drawn as big as that animation makes it
        idleSeq: -1,
        walkSeq: -1,
        scale: 2.3,
        attackSeq: -1,
        deathSeq: -1,
        hp: 1,
        damage: 0,
        speed: 0,
        radius: 0.8,
        xp: 0,
        knockbackResist: 1,
        stationary: true,
        solid: true,
        sounds: { attack: -1, hit: -1, death: -1 },
        // Up out of the Heart in its root fire
        spawnSpotAnim: OCELLUS_SPOTS.rootFire,
        charge: {
            full: BLADE_FULL,
            bullet: BLADE_BULLET,
            share: 0.06,
            stun: 4,
            fling: 3,
            shout: "It is mine!",
            spotAnim: OCELLUS_SPOTS.rootFire,
            message: "The Blade refuses him!",
            seq: OCELLUS_SEQS.expend,
        },
    },
    // The void entities (16678, 16679), thrown onto a quadrant: the Rift bursts 3 round in 8 s
    // unless it's shot down; the Siphon's beam heals him unless it's stood across or shot down
    {
        id: "ocellus_void_rift",
        name: "Void Rift",
        npcId: OCELLUS_NPCS.voidRift,
        idleSeq: OCELLUS_SEQS.voidRiftIdle,
        walkSeq: OCELLUS_SEQS.voidRiftIdle,
        attackSeq: -1,
        deathSeq: -1,
        hp: 60,
        damage: 0,
        speed: 0,
        radius: 0.6,
        xp: 0,
        knockbackResist: 1,
        stationary: true,
        healthBar: true,
        sounds: { attack: -1, hit: -1, death: -1 },
        spawnSpotAnim: OCELLUS_SPOTS.voidImpact,
        bursts: { shootable: true, fuse: 9, damage: RIFT_BURST_DAMAGE, radius: 3 },
    },
    {
        id: "ocellus_void_siphon",
        name: "Void Siphon",
        npcId: OCELLUS_NPCS.voidSiphon,
        idleSeq: OCELLUS_SEQS.voidSiphonIdle,
        walkSeq: OCELLUS_SEQS.voidSiphonIdle,
        attackSeq: -1,
        deathSeq: -1,
        hp: 80,
        damage: 0,
        speed: 0,
        radius: 0.6,
        xp: 0,
        knockbackResist: 1,
        stationary: true,
        healthBar: true,
        sounds: { attack: -1, hit: -1, death: -1 },
        spawnSpotAnim: OCELLUS_SPOTS.voidImpact,
        siphons: { heal: 20, width: 1.2, playerHeal: 1, spotAnim: OCELLUS_SPOTS.voidHeal },
        // Gone by itself 16 s after it lands (a burst of nothing)
        bursts: { shootable: true, fuse: 17, damage: 0, radius: 0 },
    },
    // Hard mode's Void Augmenter (16680): while it's up his attacks come 15% quicker; gone by
    // itself 16 s after it lands
    {
        id: "ocellus_void_augmenter",
        name: "Void Augmenter",
        npcId: OCELLUS_NPCS.voidAugmenter,
        idleSeq: OCELLUS_SEQS.voidAugmenterIdle,
        walkSeq: OCELLUS_SEQS.voidAugmenterIdle,
        attackSeq: -1,
        deathSeq: -1,
        hp: 80,
        damage: 0,
        speed: 0,
        radius: 0.6,
        xp: 0,
        knockbackResist: 1,
        stationary: true,
        healthBar: true,
        sounds: { attack: -1, hit: -1, death: -1 },
        spawnSpotAnim: OCELLUS_SPOTS.voidImpact,
        quickens: 0.85,
        bursts: { shootable: true, fuse: 17, damage: 0, radius: 0 },
    },
];
