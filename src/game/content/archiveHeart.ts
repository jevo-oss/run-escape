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
    OCELLUS_ID,
    OCELLUS_NPCS,
    OCELLUS_SEQS,
    OCELLUS_SPOTS,
} from "./ocellus";
import type {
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
// its floor, its lights, what the fight reads off it, Ocellus and the Anchor. The design is
// docs/design/ocellus.md. Built so far (its section 13): the arena, phase 1's kit and the Anchor;
// his later phases' thresholds are set, but he keeps phase 1's kit through them till they're built.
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

// What the fight reads off it (BossIntroDef.atMiddle rises at the Heart)
export const ARCHIVE_HEART_FEATURES: ArenaFeatures = {
    rise: ARCHIVE_HEART_MIDDLE,
};

// Seconds a tile his earth lands on shakes before it falls
const EARTH_FALL = 3;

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
    // The way in, which falls behind you as his intro ends, for good
    { where: chars(ARCHIVE_CHARS.bridge), skin: SKIN.bridge, group: "bridge", rebuild: 0 },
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
        // 11.12): through a hole, the pit's dark
        under: undefined,
        // A tile his earth cracks shakes 3 s before it goes (a cracked one, half that), and falls
        // back into place 10 s after
        drop: { ...wardens.drop, warn: EARTH_FALL },
        rebuild: { after: 10 },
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
    projectileScale: 2,
    impactSpotAnim: OCELLUS_SPOTS.waterImpact,
    speed: 16,
    radius: 0.4,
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
    seq: OCELLUS_SEQS.teleportOut,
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
    toMiddle: true,
    whileHp: { above: 0.85 },
    seq: OCELLUS_SEQS.charge,
    windupSpotAnim: OCELLUS_SPOTS.charge,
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

const ATTACKS: BossAttackDef[] = [
    EARTH,
    WATER,
    KEEPERS_STEP,
    RENDING_CHARGE,
    RENDING_CHARGE_DIAGONAL,
    RENDING_CHARGES,
    SEAL,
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
// bar each, a pause of 2.4 s at each threshold. Only phase 1's kit is built: through the later
// phases he keeps it, quicker by the phase, till their steps build theirs.
export const OCELLUS_HITPOINTS = 16000;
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
        // He keeps to the Heart and the rim, by his steps (phase 3's chase is to come)
        speed: 0,
        radius: 1.5,
        xp: 0,
        knockbackResist: 1,
        solid: true,
        sounds: { attack: -1, hit: -1, death: -1 },
        spawnMessage: "Ocellus awaits.",
        boss: {
            attackInterval: 1.2,
            attacks: ATTACKS,
            enrage: { message: "" },
            fallSeconds: 2,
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
                        until: 0.72,
                        status: "The Keeper",
                        opener: "The seal",
                    },
                    // Phase 1's kit till theirs are built (the design's 13, steps 6 to 8)
                    { until: 0.44, status: "The Blade", tempo: 0.9 },
                    { until: 0.14, status: "Unbound", tempo: 0.85 },
                    { status: "Ascension", tempo: 0.8 },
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
];
