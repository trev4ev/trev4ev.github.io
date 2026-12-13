import * as THREE from "three";
import { animatePuffer, makePuffer, makeDisc, makeWake } from "./tidepool.js";
import { addSeaside, makeContactShadow } from "./seaside.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";

const logic = window.UltimateLogic;
const scoresApi = window.UltimateScores;
const canvas = document.getElementById("ultimate-field");
const root = document.getElementById("ultimate");
const nameModal = document.getElementById("score-name-modal");
const nameForm = document.getElementById("score-name-form");
const nameInput = document.getElementById("score-name-input");
const nameError = document.getElementById("score-name-error");
const nameSummary = document.getElementById("score-name-summary");
const nameRandomBtn = document.getElementById("score-name-random");
const nameCloseBtn = document.getElementById("score-name-close");

const NAME_ADJECTIVES = [
    "Swift",
    "Bold",
    "Clever",
    "Brave",
    "Happy",
    "Lucky",
    "Quiet",
    "Wild",
    "Cosmic",
    "Tiny"
];
const NAME_ANIMALS = [
    "Fox",
    "Bear",
    "Wolf",
    "Cat",
    "Owl",
    "Elk",
    "Hawk",
    "Seal",
    "Puma",
    "Crow"
];

function randomBoardName() {
    const adjective =
        NAME_ADJECTIVES[Math.floor(Math.random() * NAME_ADJECTIVES.length)];
    const animal = NAME_ANIMALS[Math.floor(Math.random() * NAME_ANIMALS.length)];
    return adjective + " " + animal;
}

function setNameSummary(score) {
    if (!nameSummary) {
        return;
    }
    const n = Math.max(0, score | 0);
    nameSummary.textContent =
        "You scored " + n + (n === 1 ? " throw!" : " throws!");
}

if (!canvas || !logic) {
    throw new Error("Ultimate game failed to initialize");
}

const UNIT = 0.42;
const BODY_CENTER = 1.56;
const ACTOR_HOVER = 0.12;
const ARM_REST = {
    // lookAt mirrors local +X, so anatomical right lives on -X.
    left: new THREE.Vector3(1.18, BODY_CENTER - 0.05, 0.2),
    right: new THREE.Vector3(-1.18, BODY_CENTER - 0.05, 0.2)
};
const ARM_HOLD_RIGHT = new THREE.Vector3(-1.15, BODY_CENTER + 0.16, 0.78);
const ARM_WAVE = new THREE.Vector3(1.42, BODY_CENTER + 0.92, 0.42);
const ARM_HANDS_UP_LEFT = new THREE.Vector3(1.25, BODY_CENTER + 1.08, 0.32);
const ARM_HANDS_UP_RIGHT = new THREE.Vector3(-1.25, BODY_CENTER + 1.08, 0.32);
const ARM_TUCK_LEFT = new THREE.Vector3(0.72, BODY_CENTER + 0.22, 0.55);
const ARM_TUCK_RIGHT = new THREE.Vector3(-0.72, BODY_CENTER + 0.22, 0.55);
const DISC_HAND_LOCAL = new THREE.Vector3(-1.38, BODY_CENTER + 0.32, 1.02);
const DISC_ARM_OFFSET = new THREE.Vector3().subVectors(DISC_HAND_LOCAL, ARM_HOLD_RIGHT);
const FOOT_REST = {
    left: new THREE.Vector3(-0.5, 0.14, 0.18),
    right: new THREE.Vector3(0.5, 0.14, 0.18)
};
const HIP_REST = {
    left: new THREE.Vector3(-0.34, 0.58, 0.06),
    right: new THREE.Vector3(0.34, 0.58, 0.06)
};
const legMid = new THREE.Vector3();
const legDir = new THREE.Vector3();
const legAxis = new THREE.Vector3(0, 1, 0);
const handScratch = new THREE.Vector3();
const releaseOrigin = new THREE.Vector3();
const landingWorld = new THREE.Vector3();
let releaseReady = false;
const game = logic.createGame();
window.ultimateGame = game;

const scene = new THREE.Scene();
const seaside = addSeaside(scene);
const throwerShadow = makeContactShadow(scene);
const receiverShadow = makeContactShadow(scene);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
const cameraPos = new THREE.Vector3(0, 8, 28);
const cameraLook = new THREE.Vector3(0, 2, 0);
camera.position.copy(cameraPos);
camera.lookAt(cameraLook);

const renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true
});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

function glossy(color, extra) {
    const mat = new THREE.MeshPhongMaterial(Object.assign({
        color: color,
        shininess: 42,
        specular: 0xffe2ad,
        emissive: new THREE.Color(color).multiplyScalar(0.08)
    }, extra || {}));
    mat.userData.baseOpacity = mat.opacity;
    return mat;
}

function blinkOutOpacity(t) {
    const p = Math.max(0, Math.min(1, t));
    if (p < 0.72) {
        return Math.floor(p * 7) % 2 === 0 ? 1 : 0.08;
    }
    return Math.max(0, 1 - (p - 0.72) / 0.28);
}

function blinkInOpacity(t) {
    const p = Math.max(0, Math.min(1, t));
    if (p <= 0) {
        return 0;
    }
    if (p < 0.55) {
        return Math.floor(p * 8) % 2 === 0 ? 0.08 : 1;
    }
    return 1;
}

function setMaterialOpacity(root, alpha) {
    root.traverse(function (obj) {
        if (!obj.isMesh || !obj.material) {
            return;
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function (mat) {
            const base = mat.userData.baseOpacity != null ? mat.userData.baseOpacity : 1;
            mat.transparent = alpha < 0.999 || base < 0.999;
            mat.opacity = base * alpha;
            // Keep depth writes on so eyes/mouth stay in front of the body while fading.
            mat.depthWrite = alpha > 0.02;
        });
    });
}

function setDiscOpacity(alpha) {
    setMaterialOpacity(disc, alpha);
    disc.visible = alpha > 0.02;
}

function setActorOpacity(mesh, alpha) {
    setMaterialOpacity(mesh, alpha);
}

scene.add(new THREE.HemisphereLight(0xfff3e8, 0xb4d5e0, 1.48));
const fill = new THREE.DirectionalLight(0xffe6d5, 1.42);
fill.position.set(-7, 3, 8);
scene.add(fill);
const sun = new THREE.DirectionalLight(0xffdfae, 3.3);
sun.position.set(-16, 14, -9);
sun.castShadow = true;
sun.shadow.radius = 4;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
sun.shadow.normalBias = 0.025;
scene.add(sun, sun.target);

let throwerMesh = makePuffer(BODY_CENTER, true);
let receiverMesh = makePuffer(BODY_CENTER, false);
const disc = makeDisc();
const updateWake = makeWake(scene);
scene.add(throwerMesh, receiverMesh, disc);

const METER_HEIGHT = 2.35;
const METER_RADIUS = 0.2;
const METER_SIDE = 2.85;
const METER_FORWARD = 0.2;
const METER_MARK_RADIUS = 0.185;
const METER_MARK_THICK = 0.05;
const METER_SEGMENTS = 28;
const SCOREBOARD_SIDE = -3.44;
const SCOREBOARD_WIDTH = 2.55;
const SCOREBOARD_HEIGHT = 2.05;
const SCOREBOARD_MOBILE_BASE_Y = 3.12;
const CAM_SIDE = 1.5;
const LOOK_X = 1.5;
let camSide = CAM_SIDE;
let lookX = LOOK_X;
let camBack = 20;
let isPortrait = false;

function edgeCylinder(radius, height, color, opacity) {
    const geometry = new THREE.EdgesGeometry(
        new THREE.CylinderGeometry(radius, radius, height, METER_SEGMENTS),
        20
    );
    const material = new THREE.LineBasicMaterial({
        color: color,
        transparent: true,
        opacity: opacity,
        depthWrite: false
    });
    return new THREE.LineSegments(geometry, material);
}

const meterGroup = new THREE.Group();
scene.add(meterGroup);

const meterTrack = new THREE.Mesh(
    new THREE.CylinderGeometry(
        METER_RADIUS * 0.92,
        METER_RADIUS * 0.92,
        METER_HEIGHT,
        METER_SEGMENTS
    ),
    glossy(0xffffff, {
        shininess: 18,
        transparent: true,
        opacity: 0.28
    })
);
meterTrack.position.y = METER_HEIGHT / 2;
meterGroup.add(meterTrack);

const meterShell = edgeCylinder(METER_RADIUS, METER_HEIGHT, 0x164b53, 0.95);
meterShell.position.y = METER_HEIGHT / 2;
meterGroup.add(meterShell);

const meterGoodMin = new THREE.Mesh(
    new THREE.CylinderGeometry(
        METER_MARK_RADIUS,
        METER_MARK_RADIUS,
        METER_MARK_THICK,
        METER_SEGMENTS
    ),
    glossy(0x075653, { emissive: 0x003b43, emissiveIntensity: 0.32 })
);
meterGroup.add(meterGoodMin);

const meterGoodMax = new THREE.Mesh(
    new THREE.CylinderGeometry(
        METER_MARK_RADIUS,
        METER_MARK_RADIUS,
        METER_MARK_THICK,
        METER_SEGMENTS
    ),
    glossy(0x075653, { emissive: 0x003b43, emissiveIntensity: 0.32 })
);
meterGroup.add(meterGoodMax);

const meterFill = new THREE.Mesh(
    new THREE.CylinderGeometry(METER_RADIUS * 0.78, METER_RADIUS * 0.78, 1, METER_SEGMENTS),
    glossy(0xff5828, { emissive: 0xfc4a12, emissiveIntensity: 0.32 })
);
meterFill.castShadow = true;
meterGroup.add(meterFill);

function makeHelperLabel(text) {
    const width = 1024;
    const height = 320;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.premultiplyAlpha = true;
    const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), material);
    mesh.userData.canvas = canvas;
    mesh.userData.texture = texture;
    mesh.userData.text = "";
    mesh.visible = false;
    scene.add(mesh);
    setHelperLabelText(mesh, text);
    return mesh;
}

function setHelperLabelText(mesh, text) {
    if (mesh.userData.text === text) {
        return;
    }
    mesh.userData.text = text;
    const canvas = mesh.userData.canvas;
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    const lines = String(text).split("\n");
    ctx.clearRect(0, 0, width, height);
    ctx.font = "800 76px Nunito, Noto Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lineHeight = 88;
    const startY = height / 2 - ((lines.length - 1) * lineHeight) / 2;
    ctx.fillStyle = "#06464a";
    for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], width / 2, startY + i * lineHeight);
    }
    mesh.userData.texture.needsUpdate = true;
}

const helperLabel = makeHelperLabel("hold to power up\nrelease to throw");
let showFirstThrowHelper = true;
let labelFont = null;
let streakMesh = null;
let streakShown = -1;
let streakAnim = 0;
const streakMat = glossy(0xff5828, { emissive: 0xfc4a12, emissiveIntensity: 0.28 });

let leaderboardTop = [];
let leaderboardPlayer = null;
let clearPlayerAfterNextThrow = false;
let scoreboardDirty = true;
let scoreSubmitInFlight = false;
let pendingScore = null;
let namePromptResolver = null;

function makeScoreboard() {
    const width = 1024;
    const height = 820;
    const boardCanvas = document.createElement("canvas");
    boardCanvas.width = width;
    boardCanvas.height = height;
    const texture = new THREE.CanvasTexture(boardCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.premultiplyAlpha = true;
    const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(SCOREBOARD_WIDTH, SCOREBOARD_HEIGHT),
        material
    );
    mesh.userData.canvas = boardCanvas;
    mesh.userData.texture = texture;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
}

const scoreboard = makeScoreboard();

function fitNameToWidth(ctx, name, maxWidth) {
    const value = String(name || "");
    if (!value || maxWidth <= 0) {
        return "";
    }
    if (ctx.measureText(value).width <= maxWidth) {
        return value;
    }
    const ellipsis = "…";
    let low = 0;
    let high = value.length;
    let best = ellipsis;
    while (low <= high) {
        const mid = (low + high) >> 1;
        const candidate = value.slice(0, mid) + ellipsis;
        if (ctx.measureText(candidate).width <= maxWidth) {
            best = candidate;
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }
    return best;
}

function paintScoreboard() {
    const boardCanvas = scoreboard.userData.canvas;
    const ctx = boardCanvas.getContext("2d");
    const width = boardCanvas.width;
    const height = boardCanvas.height;
    ctx.clearRect(0, 0, width, height);

    // Soft sign plate
    const radius = 48;
    ctx.fillStyle = "rgba(255, 250, 230, 0.92)";
    ctx.strokeStyle = "rgba(26, 108, 107, 0.55)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(radius, 36);
    ctx.lineTo(width - radius, 36);
    ctx.quadraticCurveTo(width - 24, 36, width - 24, 36 + radius);
    ctx.lineTo(width - 24, height - 36 - radius);
    ctx.quadraticCurveTo(width - 24, height - 36, width - radius, height - 36);
    ctx.lineTo(radius, height - 36);
    ctx.quadraticCurveTo(24, height - 36, 24, height - 36 - radius);
    ctx.lineTo(24, 36 + radius);
    ctx.quadraticCurveTo(24, 36, radius, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const padX = 70;
    const scoreX = width - 70;
    const nameGap = 28;
    const scoreGap = 28;
    const showPlayer = !!(leaderboardPlayer && !leaderboardPlayer.inTop3);
    const rowCount = showPlayer ? 4 : 3;
    const titleY = 118;
    const rowsTop = 190;
    const rowsBottom = height - 56;
    const rowH = (rowsBottom - rowsTop) / rowCount;

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#143c41";
    ctx.font = "800 78px Nunito, Noto Sans, sans-serif";
    ctx.fillText("Leaderboard", padX, titleY);

    function drawRow(y, rankLabel, name, score, highlight) {
        const band = Math.min(110, rowH * 0.78);
        if (highlight) {
            ctx.fillStyle = "rgba(252, 180, 91, 0.45)";
            ctx.fillRect(48, y - band / 2, width - 96, band);
        }
        ctx.fillStyle = highlight ? "#123d3d" : "#225052";
        ctx.textAlign = "left";
        ctx.font = "800 68px Nunito, Noto Sans, sans-serif";
        ctx.fillText(rankLabel, padX, y);
        const rankWidth = ctx.measureText(rankLabel).width;
        const nameX = padX + rankWidth + nameGap;
        if (name) {
            const scoreText = String(score);
            ctx.font = "800 68px Nunito, Noto Sans, sans-serif";
            const scoreWidth = ctx.measureText(scoreText).width;
            const nameMaxWidth = Math.max(0, scoreX - scoreWidth - scoreGap - nameX);
            ctx.font = "700 64px Nunito, Noto Sans, sans-serif";
            ctx.fillText(fitNameToWidth(ctx, name, nameMaxWidth), nameX, y);
            ctx.textAlign = "right";
            ctx.fillStyle = "#06464a";
            ctx.font = "800 68px Nunito, Noto Sans, sans-serif";
            ctx.fillText(scoreText, scoreX, y);
            ctx.textAlign = "left";
        } else {
            ctx.font = "700 64px Nunito, Noto Sans, sans-serif";
            ctx.fillStyle = "#427875";
            ctx.fillText("—", nameX, y);
        }
    }

    const rows = leaderboardTop.slice(0, 3);
    for (let i = 0; i < 3; i++) {
        const y = rowsTop + rowH * (i + 0.5);
        const row = rows[i];
        drawRow(
            y,
            String(i + 1) + ".",
            row ? row.playerName : null,
            row ? row.score : null,
            !!(row && row.isPlayer)
        );
    }

    if (showPlayer) {
        const y = rowsTop + rowH * 3.5;
        drawRow(
            y,
            "#" + leaderboardPlayer.rank,
            leaderboardPlayer.playerName,
            leaderboardPlayer.score,
            true
        );
    }

    scoreboard.userData.texture.needsUpdate = true;
    scoreboardDirty = false;
}

function setLeaderboard(top3, player, options) {
    leaderboardTop = top3 || [];
    leaderboardPlayer = player || null;
    if (options && options.armClearOnNextThrow && leaderboardPlayer) {
        clearPlayerAfterNextThrow = true;
    }
    scoreboardDirty = true;
}

function clearLeaderboardPlayer() {
    if (!leaderboardPlayer && !clearPlayerAfterNextThrow) {
        return;
    }
    leaderboardPlayer = null;
    clearPlayerAfterNextThrow = false;
    leaderboardTop = leaderboardTop.map(function (row) {
        return Object.assign({}, row, { isPlayer: false });
    });
    scoreboardDirty = true;
}

function buildOptimisticLeaderboard(score, playerName) {
    const optimisticId = "optimistic-local";
    const others = (leaderboardTop || []).map(function (row) {
        return {
            id: row.id,
            playerName: row.playerName,
            score: row.score,
            isPlayer: false
        };
    });
    const self = {
        id: optimisticId,
        playerName: playerName,
        score: score,
        isPlayer: true
    };
    const sorted = others.concat([self]).sort(function (a, b) {
        if (b.score !== a.score) {
            return b.score - a.score;
        }
        // Existing rows keep precedence over the new optimistic entry on ties.
        if (a.id === optimisticId) {
            return 1;
        }
        if (b.id === optimisticId) {
            return -1;
        }
        return 0;
    });
    const rank = sorted.findIndex(function (row) {
        return row.id === optimisticId;
    }) + 1;
    const inTop3 = rank > 0 && rank <= 3;
    const top3 = sorted.slice(0, 3).map(function (row, index) {
        return {
            rank: index + 1,
            id: row.id,
            playerName: row.playerName,
            score: row.score,
            isPlayer: !!row.isPlayer
        };
    });
    return {
        top3: top3,
        player: {
            id: optimisticId,
            playerName: playerName,
            score: score,
            rank: rank,
            inTop3: inTop3
        }
    };
}

function showNameError(message) {
    if (!nameError) {
        return;
    }
    if (!message) {
        nameError.hidden = true;
        nameError.textContent = "";
        return;
    }
    nameError.hidden = false;
    nameError.textContent = message;
}

function promptForName(score) {
    if (!nameModal || !nameForm || !nameInput) {
        return Promise.resolve(scoresApi ? scoresApi.getStoredName() : "");
    }
    const existing = scoresApi ? scoresApi.getStoredName() : "";
    if (existing) {
        return Promise.resolve(existing);
    }
    return new Promise(function (resolve) {
        namePromptResolver = resolve;
        showNameError("");
        setNameSummary(score);
        nameInput.value = "";
        nameModal.hidden = false;
        window.setTimeout(function () {
            nameInput.focus();
            nameInput.select();
        }, 30);
    });
}

function closeNameModal(name) {
    if (nameModal) {
        nameModal.hidden = true;
    }
    showNameError("");
    const resolver = namePromptResolver;
    namePromptResolver = null;
    if (resolver) {
        resolver(name || "");
    }
}

async function refreshTopScores() {
    if (!scoresApi) {
        return;
    }
    const top3 = await scoresApi.fetchTopScores();
    setLeaderboard(top3, leaderboardPlayer, null);
}

async function handleFinishedRun(score) {
    if (!scoresApi || scoreSubmitInFlight || score < 1) {
        return;
    }
    scoreSubmitInFlight = true;
    pendingScore = score;
    const previousTop = leaderboardTop.slice();
    const previousPlayer = leaderboardPlayer;
    try {
        let attempts = 0;
        while (attempts < 3) {
            attempts += 1;
            const playerName = await promptForName(score);
            if (!playerName) {
                if (scoresApi) {
                    scoresApi.clearRun();
                }
                return;
            }
            const optimistic = buildOptimisticLeaderboard(score, playerName);
            setLeaderboard(optimistic.top3, optimistic.player, {
                armClearOnNextThrow: true
            });
            try {
                const result = await scoresApi.submitScore(score, playerName);
                if (result && result.top3) {
                    setLeaderboard(result.top3, result.player || null, {
                        armClearOnNextThrow: true
                    });
                } else {
                    await refreshTopScores();
                }
                return;
            } catch (err) {
                const message = (err && err.message) || "Could not save score";
                const needsNewName =
                    /name|different|characters|letters/i.test(message);
                // Roll back the optimistic board until we have a good name / answer.
                setLeaderboard(previousTop, previousPlayer, null);
                clearPlayerAfterNextThrow = false;
                if (needsNewName) {
                    try {
                        window.localStorage.removeItem(scoresApi.NAME_KEY);
                    } catch (storageErr) {
                        // Ignore.
                    }
                    if (nameModal && nameInput) {
                        setNameSummary(score);
                        nameModal.hidden = false;
                        showNameError(message);
                        nameInput.focus();
                        // Re-enter promptForName wait loop.
                        await new Promise(function (resolve) {
                            namePromptResolver = resolve;
                        });
                        continue;
                    }
                }
                console.warn("ultimate score submit failed", err);
                await refreshTopScores();
                return;
            }
        }
    } finally {
        pendingScore = null;
        scoreSubmitInFlight = false;
    }
}

if (nameRandomBtn && nameInput) {
    nameRandomBtn.addEventListener("click", function () {
        nameInput.value = randomBoardName();
        showNameError("");
        nameInput.focus();
        nameInput.select();
    });
}

if (nameCloseBtn) {
    nameCloseBtn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        closeNameModal("");
    });
}

if (nameForm) {
    nameForm.addEventListener("submit", function (event) {
        event.preventDefault();
        const value = (nameInput && nameInput.value ? nameInput.value : "").trim();
        if (!value) {
            showNameError("Enter a name to continue");
            return;
        }
        if (scoresApi && value.length > scoresApi.MAX_NAME_LEN) {
            showNameError("Keep it to " + scoresApi.MAX_NAME_LEN + " characters");
            return;
        }
        if (!/^[A-Za-z0-9][A-Za-z0-9 _\-']*$/.test(value)) {
            showNameError("Letters, numbers, spaces, - _ ' only");
            return;
        }
        if (scoresApi) {
            scoresApi.setStoredName(value);
        }
        closeNameModal(value);
    });
}

refreshTopScores();

function clearStreakMesh() {
    if (!streakMesh) {
        return;
    }
    scene.remove(streakMesh);
    streakMesh.geometry.dispose();
    streakMesh = null;
    streakShown = -1;
}

function syncStreakMesh(streak) {
    if (streak <= 0 || !labelFont) {
        clearStreakMesh();
        streakAnim = 0;
        return;
    }
    if (streak === streakShown && streakMesh) {
        return;
    }
    clearStreakMesh();
    const geometry = new TextGeometry(String(streak), {
        font: labelFont,
        size: 0.9,
        depth: 0.2,
        curveSegments: 6,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelOffset: 0,
        bevelSegments: 2
    });
    geometry.computeBoundingBox();
    geometry.center();
    streakMesh = new THREE.Mesh(geometry, streakMat);
    streakMesh.castShadow = true;
    streakMesh.scale.setScalar(0.001);
    scene.add(streakMesh);
    streakShown = streak;
    streakAnim = 0;
}

new FontLoader().load(
    "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json",
    function (font) {
        labelFont = font;
        if (game.streak > 0) {
            syncStreakMesh(game.streak);
        }
    }
);

function fieldToWorld(x, y, height) {
    return new THREE.Vector3(
        (x - logic.FIELD.width / 2) * UNIT * Math.min(1, camera.aspect * 0.91),
        height || 0,
        (y - logic.FIELD.height / 2) * UNIT
    );
}

const desiredCam = new THREE.Vector3();
const desiredLook = new THREE.Vector3();
const throwerWorld = new THREE.Vector3();
const receiverWorld = new THREE.Vector3();
const faceDummy = new THREE.Object3D();
const lookFrom = new THREE.Quaternion();
const lookTo = new THREE.Quaternion();
const missHoldCam = new THREE.Vector3();
const missHoldLook = new THREE.Vector3();
const resetCam = new THREE.Vector3();
const resetLook = new THREE.Vector3();
const MISS_PAUSE = 0.5;
const MISS_PAN = 1.1;
// Keep MISS_PAUSE + MISS_PAN in sync with UltimateLogic.RESULT_DURATION so
// aiming unlocks as soon as the camera finishes returning.
const MISS_DISC_OUT_END = 0.55;
const MISS_DISC_IN_START = 0.7;
const MISS_DISC_IN_END = 1.35;
const MISS_RECEIVER_RETURN_START = 0.2;
const MISS_RECEIVER_RETURN_END = 1.25;

function lookAtFlat(quat, from, toX, toZ) {
    faceDummy.position.copy(from);
    faceDummy.up.set(0, 1, 0);
    faceDummy.lookAt(toX, from.y, toZ);
    quat.copy(faceDummy.quaternion);
}

function poseArm(arm, rest, hold, amount) {
    arm.position.lerpVectors(rest, hold, amount);
}

const CAMERA_IDLE_ANIMS = ["wave", "sway", "discShow", "spin", "backflip"];
const CAMERA_IDLE_DURATION = {
    wave: 2.6,
    sway: 2.8,
    discShow: 2.8,
    spin: 2.15,
    backflip: 1.7
};
const CAMERA_IDLE_PAUSE_MIN = 2.2;
const CAMERA_IDLE_PAUSE_MAX = 4.5;
const PASSIVE_IDLE_DELAY = 5;
let cameraIdleAnim = "stand";
let cameraIdleT = 0;
let cameraIdleDuration = 2.8;
let idleReturnTurn = 0;
let lastActiveAt = 0;

function cameraIdleProgress() {
    return Math.min(1, cameraIdleT / Math.max(0.001, cameraIdleDuration));
}

function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

// Stunt motion finishes early so the last beat can settle into a stand.
function cameraIdleActionT(t) {
    return smoothstep(0, 0.72, t);
}

// Pose intensity: ease in, hold, then ease back to the default stand.
function cameraIdlePoseBlend(t) {
    if (t < 0.14) {
        return smoothstep(0, 0.14, t);
    }
    if (t < 0.7) {
        return 1;
    }
    return 1 - smoothstep(0.7, 0.95, t);
}

function applyDefaultStandPose(mesh, elapsed) {
    const breath = Math.sin(elapsed * 2.1) * 0.04;
    poseArm(mesh.userData.rightArm, ARM_REST.right, ARM_HOLD_RIGHT, 0.94 + breath * 0.4);
    mesh.userData.leftArm.position.copy(ARM_REST.left);
    mesh.userData.leftArm.position.y = ARM_REST.left.y - breath * 2.2;
    resetFeet(mesh);
}

function pickCameraIdleAnim() {
    if (cameraIdleAnim !== "stand") {
        // Pause in the default stand between flourishes.
        cameraIdleAnim = "stand";
        cameraIdleDuration =
            CAMERA_IDLE_PAUSE_MIN +
            Math.random() * (CAMERA_IDLE_PAUSE_MAX - CAMERA_IDLE_PAUSE_MIN);
        cameraIdleT = 0;
        return;
    }
    const options = CAMERA_IDLE_ANIMS.filter((name) => name !== cameraIdleAnim);
    cameraIdleAnim = options[Math.floor(Math.random() * options.length)];
    cameraIdleDuration = CAMERA_IDLE_DURATION[cameraIdleAnim] || 2.5;
    cameraIdleT = 0;
}

function applyCameraIdlePose(mesh, elapsed) {
    if (cameraIdleAnim === "stand") {
        applyDefaultStandPose(mesh, elapsed);
        return;
    }

    const t = cameraIdleProgress();
    const blend = cameraIdlePoseBlend(t);
    const left = mesh.userData.leftArm;
    const right = mesh.userData.rightArm;

    // Always lean toward the default disc-hold so outros settle cleanly.
    applyDefaultStandPose(mesh, elapsed);

    if (cameraIdleAnim === "wave") {
        poseArm(left, ARM_REST.left, ARM_WAVE, blend);
        left.position.x += Math.sin(elapsed * 9) * 0.38 * blend;
        left.position.y += Math.sin(elapsed * 9 + 0.6) * 0.08 * blend;
        resetFeet(mesh);
    } else if (cameraIdleAnim === "sway") {
        left.position.set(
            ARM_REST.left.x + Math.sin(elapsed * 1.7) * 0.12 * blend,
            ARM_REST.left.y + Math.sin(elapsed * 2.1) * 0.1 * blend,
            ARM_REST.left.z + 0.08 * blend
        );
        right.position.y += Math.sin(elapsed * 1.7 + 1) * 0.06 * blend;
        mesh.userData.leftFoot.position.set(
            FOOT_REST.left.x + Math.sin(elapsed * 1.7) * 0.05 * blend,
            FOOT_REST.left.y,
            FOOT_REST.left.z
        );
        mesh.userData.rightFoot.position.set(
            FOOT_REST.right.x + Math.sin(elapsed * 1.7 + Math.PI) * 0.05 * blend,
            FOOT_REST.right.y,
            FOOT_REST.right.z
        );
        syncLegs(mesh);
    } else if (cameraIdleAnim === "discShow") {
        left.position.y += Math.sin(elapsed * 2.2) * 0.06 * blend;
        const tip = (0.5 + Math.sin(elapsed * 3.4) * 0.5) * blend;
        right.position.set(
            ARM_HOLD_RIGHT.x - tip * 0.08,
            ARM_HOLD_RIGHT.y + tip * 0.55,
            ARM_HOLD_RIGHT.z + tip * 0.28
        );
        resetFeet(mesh);
    } else if (cameraIdleAnim === "spin") {
        left.position.lerpVectors(ARM_REST.left, ARM_HANDS_UP_LEFT, blend);
        right.position.lerpVectors(ARM_HOLD_RIGHT, ARM_HANDS_UP_RIGHT, blend);
        resetFeet(mesh);
    } else if (cameraIdleAnim === "backflip") {
        left.position.lerpVectors(ARM_REST.left, ARM_TUCK_LEFT, blend);
        right.position.lerpVectors(ARM_HOLD_RIGHT, ARM_TUCK_RIGHT, blend);
        resetFeet(mesh);
    }
}

function updateCameraIdleAnim(dt) {
    cameraIdleT += dt;
    if (cameraIdleT >= cameraIdleDuration) {
        pickCameraIdleAnim();
    }
}

function markUserActive() {
    lastActiveAt = elapsed;
}

function beginPassiveCameraIdle() {
    faceCameraIdle = true;
    idleReturnTurn = 1;
    cameraIdleAnim = "stand";
    cameraIdleDuration =
        CAMERA_IDLE_PAUSE_MIN + Math.random() * (CAMERA_IDLE_PAUSE_MAX - CAMERA_IDLE_PAUSE_MIN);
    cameraIdleT = 0;
}
function resetFeet(mesh) {
    mesh.userData.leftFoot.position.copy(FOOT_REST.left);
    mesh.userData.rightFoot.position.copy(FOOT_REST.right);
    mesh.userData.leftFoot.rotation.set(0, 0, 0);
    mesh.userData.rightFoot.rotation.set(0, 0, 0);
    syncLegs(mesh);
}

function syncLegs(mesh) {
    placeLeg(mesh.userData.leftLeg, HIP_REST.left, mesh.userData.leftFoot.position);
    placeLeg(mesh.userData.rightLeg, HIP_REST.right, mesh.userData.rightFoot.position);
}

function placeLeg(leg, hip, foot) {
    legMid.addVectors(hip, foot).multiplyScalar(0.5);
    leg.position.copy(legMid);
    legDir.subVectors(foot, hip);
    const len = Math.max(0.25, legDir.length());
    leg.scale.set(1, len / 0.7, 1);
    leg.quaternion.setFromUnitVectors(legAxis, legDir.normalize());
}

function poseRun(mesh, phase, amount) {
    const stride = Math.sin(phase);
    const leftLift = Math.max(0, stride);
    const rightLift = Math.max(0, -stride);
    mesh.userData.leftFoot.position.set(
        FOOT_REST.left.x,
        FOOT_REST.left.y + leftLift * 0.26 * amount,
        FOOT_REST.left.z + stride * 0.4 * amount
    );
    mesh.userData.rightFoot.position.set(
        FOOT_REST.right.x,
        FOOT_REST.right.y + rightLift * 0.26 * amount,
        FOOT_REST.right.z - stride * 0.4 * amount
    );
    mesh.userData.leftFoot.rotation.x = -stride * 0.65 * amount;
    mesh.userData.rightFoot.rotation.x = stride * 0.65 * amount;
    syncLegs(mesh);
}

function placeDiscInRightHand(mesh, target) {
    mesh.updateMatrixWorld(true);
    // Follow the fin through idle flourishes and the throwing wind-up.
    target.copy(mesh.userData.rightArm.position).add(DISC_ARM_OFFSET);
    mesh.localToWorld(target);
}

function orientHeldDisc(mesh) {
    disc.quaternion.copy(mesh.quaternion);
    disc.rotateX(0.22);
    disc.rotateZ(-0.04);
}

function parkActor(mesh) {
    mesh.visible = false;
}

function showActor(mesh) {
    mesh.visible = true;
}

function updateMeter() {
    root.dataset.state = game.state;
    root.dataset.result = game.result || "";
}

function placeActors(elapsed, dt = 0) {
    const caught = game.state === "result" && game.result === "caught";
    const miss = game.state === "result" && game.result !== "caught";
    const aiming = game.state === "aiming";
    const throwing = game.state === "throwing";
    const receiverPos = logic.receiverVisual(game);
    if (aiming && receiverIntro > 0) {
        receiverPos.x += 19 * receiverIntro;
    } else if (miss) {
        const home = logic.cutStart(game);
        const returnT = Math.max(
            0,
            Math.min(
                1,
                (game.resultT - MISS_RECEIVER_RETURN_START) /
                    (MISS_RECEIVER_RETURN_END - MISS_RECEIVER_RETURN_START)
            )
        );
        const returnEase = returnT * returnT * (3 - 2 * returnT);
        receiverPos.x = game.receiver.x + (home.x - game.receiver.x) * returnEase;
        receiverPos.y = game.receiver.y + (home.y - game.receiver.y) * returnEase;
    }
    const dir = logic.throwDirection(game);
    const missDiscIn = miss && game.resultT >= MISS_DISC_IN_START;
    // Stage both players together for the greeting, then send the receiver
    // downfield during the existing turn. Never move the logical catch point.
    const greeting = faceCameraIdle ? 1 - smoothstep(0, 1, idleReturnTurn) : smoothstep(0, 1, openTurn);
    const introRunning = aiming && (receiverIntro > 0 || (greeting > 0 && greeting < 1));
    const receiverRunning = throwing || introRunning;
    const willCatch = throwing && logic.judgeLanding(game, game.landing) === "caught";
    const runPhase = elapsed * 12;
    const bob = aiming || missDiscIn ? Math.sin(elapsed * 2.4) * 0.014 : 0;
    const runBob = receiverRunning ? Math.abs(Math.cos(runPhase)) * 0.19 * (1 - smoothstep(0.72, 1, game.throwT)) : 0;
    const flight = Math.max(0, Math.min(1, game.throwT || 0));
    throwerWorld.copy(fieldToWorld(game.thrower.x, game.thrower.y, 0));
    receiverWorld.copy(fieldToWorld(receiverPos.x, receiverPos.y, 0));
    if (greeting > 0) {
        const startX = isPortrait ? 2.75 : 5.85;
        receiverWorld.x = THREE.MathUtils.lerp(receiverWorld.x, startX + receiverIntro * 6, greeting);
        receiverWorld.z = THREE.MathUtils.lerp(receiverWorld.z, throwerWorld.z - (isPortrait ? 14 : 2.7), greeting);
    }

    if (caught) {
        parkActor(throwerMesh);
    } else {
        showActor(throwerMesh);
        throwerMesh.position.copy(throwerWorld);
        throwerMesh.position.y = ACTOR_HOVER + bob;
        if (loadIntro > 0) {
            const appear = 1 - loadIntro;
            const easedAppear = appear * appear * (3 - 2 * appear);
            // Rise out of the ground rather than fading in place.
            throwerMesh.position.y = ACTOR_HOVER + bob - (1 - easedAppear) * 2.6;
        }
        if (catchTurn > 0 || openTurn > 0) {
            const turn = catchTurn > 0 ? catchTurn : openTurn;
            const turnProgress = 1 - turn;
            const eased = turnProgress * turnProgress * (3 - 2 * turnProgress);
            lookAtFlat(lookFrom, throwerWorld, cameraPos.x, cameraPos.z);
            lookAtFlat(lookTo, throwerWorld, receiverWorld.x, receiverWorld.z);
            throwerMesh.quaternion.slerpQuaternions(lookFrom, lookTo, eased);
        } else if (idleReturnTurn > 0) {
            const turnProgress = 1 - idleReturnTurn;
            const eased = turnProgress * turnProgress * (3 - 2 * turnProgress);
            lookAtFlat(lookFrom, throwerWorld, cameraPos.x, cameraPos.z);
            lookAtFlat(lookTo, throwerWorld, receiverWorld.x, receiverWorld.z);
            // Turn from field-facing back to the camera.
            throwerMesh.quaternion.slerpQuaternions(lookTo, lookFrom, eased);
        } else if (faceCameraIdle || loadIntro > 0) {
            lookAtFlat(lookFrom, throwerWorld, cameraPos.x, cameraPos.z);
            throwerMesh.quaternion.copy(lookFrom);
            const idleT = cameraIdleProgress();
            const actionT = cameraIdleActionT(idleT);
            if (cameraIdleAnim === "spin" && faceCameraIdle) {
                throwerMesh.rotateY(actionT * Math.PI * 2);
            } else if (cameraIdleAnim === "backflip" && faceCameraIdle) {
                const jump = Math.sin(actionT * Math.PI) * 2.1;
                throwerMesh.position.y += jump;
                throwerMesh.rotateX(-actionT * Math.PI * 2);
            } else if (
                faceCameraIdle &&
                loadIntro <= 0 &&
                !game.charging &&
                cameraIdleAnim !== "stand"
            ) {
                // Soft lean while greeting the camera.
                throwerMesh.rotateZ(Math.sin(elapsed * 1.5) * 0.045 * cameraIdlePoseBlend(idleT));
            }
        } else {
            throwerMesh.lookAt(receiverWorld.x, throwerMesh.position.y, receiverWorld.z);
        }
    }

    showActor(receiverMesh);
    throwerMesh.rotateY(0.43 * greeting);
    receiverMesh.position.copy(receiverWorld);
    receiverMesh.position.y = ACTOR_HOVER + runBob + (introRunning ? (1 - receiverIntro) * 0.08 : 0);

    // Smooth left yaw in/out so run facing doesn't snap.
    const targetFaceYaw = throwing ? 0.72 * (1 - smoothstep(0.6, 0.93, flight)) : introRunning ? 0.85 : 0;
    if (dt > 0) {
        receiverFaceYaw = THREE.MathUtils.damp(receiverFaceYaw, targetFaceYaw, 7, dt);
    }
    const lookBlend = Math.max(0, Math.min(1, receiverFaceYaw / 0.85));
    const cutFrom = logic.cutStart(game);
    const cutFromWorld = fieldToWorld(cutFrom.x, cutFrom.y, 0);
    const cutLookX = THREE.MathUtils.lerp(cutFromWorld.x, receiverWorld.x, 0.35);
    const cutLookZ = THREE.MathUtils.lerp(throwerWorld.z, cameraPos.z, 0.35);
    // Blend cut aim only while throwing; intro keeps eyes on the thrower.
    const runLookX = THREE.MathUtils.lerp(throwerWorld.x, cutLookX, throwing ? lookBlend : 0);
    const runLookZ = THREE.MathUtils.lerp(throwerWorld.z, cutLookZ, throwing ? lookBlend : 0);
    receiverMesh.lookAt(runLookX, receiverMesh.position.y, runLookZ);
    receiverMesh.rotateY((isPortrait ? -0.26 : 0.46) * greeting);
    if (receiverFaceYaw > 0.0005) {
        receiverMesh.rotateY(-receiverFaceYaw);
    }
    if (lookBlend > 0.01) {
        const sideLean = THREE.MathUtils.clamp((receiverWorld.x - cutFromWorld.x) * 0.03, -0.28, 0.28);
        receiverMesh.rotateZ(-sideLean * (throwing ? lookBlend : 0));
    }

    const armWave = Math.sin(elapsed * 2.2) * 0.18;
    const catchReach = throwing ? Math.max(0, Math.min(1, (flight - 0.62) / 0.38)) : 0;
    const runSwing = Math.sin(runPhase);
    const cameraGreeting =
        faceCameraIdle && !game.charging && openTurn <= 0 && idleReturnTurn <= 0 && loadIntro < 0.45;
    let throwArm = 0;
    if (aiming || missDiscIn || catchTurn > 0 || loadIntro > 0) {
        if (cameraGreeting) {
            if (dt > 0) {
                updateCameraIdleAnim(dt);
            }
            applyCameraIdlePose(throwerMesh, elapsed);
        } else {
            poseArm(throwerMesh.userData.rightArm, ARM_REST.right, ARM_HOLD_RIGHT, 1);
            throwerMesh.userData.leftArm.position.copy(ARM_REST.left);
            throwerMesh.userData.leftArm.position.y = ARM_REST.left.y - armWave * 0.4;
            resetFeet(throwerMesh);
        }
        if (introRunning) {
            receiverMesh.userData.leftArm.position.set(
                ARM_REST.left.x,
                ARM_REST.left.y + runSwing * 0.28,
                ARM_REST.left.z - runSwing * 0.35
            );
            receiverMesh.userData.rightArm.position.set(
                ARM_REST.right.x,
                ARM_REST.right.y - runSwing * 0.28,
                ARM_REST.right.z + runSwing * 0.35
            );
            poseRun(receiverMesh, runPhase, 1);
        } else {
            poseArm(receiverMesh.userData.rightArm, ARM_REST.right, ARM_REST.right, 0);
            poseArm(receiverMesh.userData.leftArm, ARM_REST.left, ARM_REST.left, 0);
            resetFeet(receiverMesh);
        }
    } else if (throwing) {
        // Hold through a short whip, then follow through / retract.
        if (flight < 0.05) {
            throwArm = 1;
        } else if (flight < 0.22) {
            throwArm = 1 - (flight - 0.05) / 0.17;
        } else {
            throwArm = 0;
        }
        poseArm(throwerMesh.userData.rightArm, ARM_REST.right, ARM_HOLD_RIGHT, throwArm);
        throwerMesh.userData.leftArm.position.copy(ARM_REST.left);
        throwerMesh.userData.leftArm.position.y = ARM_REST.left.y - armWave * 0.4;
        resetFeet(throwerMesh);
        // Receiver runs with alternating legs and opposite arm swing.
        const reachMix = 1 - catchReach;
        receiverMesh.userData.leftArm.position.set(
            ARM_REST.left.x,
            ARM_REST.left.y + runSwing * 0.32 * reachMix + catchReach * 0.12,
            ARM_REST.left.z - runSwing * 0.4 * reachMix
        );
        poseArm(receiverMesh.userData.rightArm, ARM_REST.right, ARM_HOLD_RIGHT, catchReach);
        if (catchReach < 1) {
            receiverMesh.userData.rightArm.position.y += -runSwing * 0.32 * reachMix;
            receiverMesh.userData.rightArm.position.z += runSwing * 0.4 * reachMix;
        }
        poseRun(receiverMesh, runPhase, Math.max(0.35, reachMix));
    } else {
        if (throwerMesh.visible) {
            poseArm(throwerMesh.userData.rightArm, ARM_REST.right, ARM_REST.right, 0);
            poseArm(throwerMesh.userData.leftArm, ARM_REST.left, ARM_REST.left, 0);
            resetFeet(throwerMesh);
        }
        poseArm(receiverMesh.userData.rightArm, ARM_REST.right, ARM_REST.right, 0);
        poseArm(receiverMesh.userData.leftArm, ARM_REST.left, ARM_REST.left, 0);
        resetFeet(receiverMesh);
    }

    const windup = game.charging ? game.power : throwing
        ? game.lockedPower * (1 - smoothstep(0, 0.075, flight)) : 0;
    const whip = throwing ? Math.sin(Math.PI * smoothstep(0, 0.23, flight)) : 0;
    throwerMesh.rotateY(0.68 * windup - 0.54 * whip);
    throwerMesh.userData.rightArm.position.z += 0.44 * whip - 0.65 * windup;
    const hop = catchTurn > 0 ? Math.sin(Math.PI * smoothstep(0, 0.52, 1 - catchTurn)) : 0;
    throwerMesh.position.y += hop * 0.58;
    throwerMesh.userData.leftArm.position.y += hop * 0.9;
    const leap = willCatch ? Math.sin(Math.PI * smoothstep(0.74, 1, flight)) : 0;
    receiverMesh.position.y += leap * 0.76;
    receiverMesh.userData.rightArm.position.y += leap * 0.55;
    const bounce = greeting * Math.max(0, Math.sin(elapsed * 3.4 + 1.1));
    receiverMesh.position.y += 0.26 * bounce;
    receiverMesh.rotateZ(-0.1 * greeting);
    receiverMesh.userData.leftArm.position.y += 0.38 * bounce;
    receiverMesh.userData.rightArm.position.z += 0.55 * greeting;
    receiverMesh.userData.rightArm.position.y += 0.2 * greeting;
    if (bounce > 0) {
        poseRun(receiverMesh, elapsed * 3.4 + 1.1, bounce);
    }
    animatePuffer(throwerMesh, elapsed, -0.09 * windup + hop * 0.06);
    animatePuffer(receiverMesh, elapsed + 1.2, leap * 0.07);

    if (aiming || caught) {
        const holder = caught ? receiverMesh : throwerMesh;
        placeDiscInRightHand(holder, disc.position);
        orientHeldDisc(holder);
        setDiscOpacity(1);
        releaseReady = false;
    } else if (miss) {
        if (!missDiscIn) {
            disc.position.copy(fieldToWorld(game.disc.x, game.disc.y, 0.12));
            disc.rotation.x = 0.2;
            disc.rotation.z = 0.05;
            setDiscOpacity(blinkOutOpacity(game.resultT / MISS_DISC_OUT_END));
        } else {
            placeDiscInRightHand(throwerMesh, disc.position);
            orientHeldDisc(throwerMesh);
            setDiscOpacity(
                blinkInOpacity(
                    (game.resultT - MISS_DISC_IN_START) /
                        (MISS_DISC_IN_END - MISS_DISC_IN_START)
                )
            );
        }
        releaseReady = false;
    } else if (throwing) {
        if (!releaseReady || flight < 0.05) {
            placeDiscInRightHand(throwerMesh, releaseOrigin);
            releaseReady = true;
        }
        const path = logic.flightPath(flight, game.lockedPower);
        landingWorld.copy(fieldToWorld(game.landing.x, game.landing.y, 0.12));
        if (willCatch) {
            // Lead the runner's hand, avoiding a last-frame snap on edge catches.
            placeDiscInRightHand(receiverMesh, handScratch);
            landingWorld.lerp(handScratch, smoothstep(0.54, 1, flight));
        }
        disc.position.lerpVectors(releaseOrigin, landingWorld, path.progress);
        // Bank away from the runner's narrower cut on portrait screens.
        const bankSide = isPortrait ? -1 : 1;
        disc.position.x += bankSide * path.bank * UNIT;
        disc.position.y += path.height * 4.4;
        if (flight < 0.05) {
            orientHeldDisc(throwerMesh);
        } else {
            disc.rotation.set(0.22, 0, bankSide * path.height * 0.42 - 0.04);
            disc.rotateY(path.progress * Math.PI * 14);
        }
        setDiscOpacity(1);
    }

    updateWake(elapsed, disc.position, throwing && flight > 0.05 ? game.disc.height : 0);
    if (aiming && receiverIntro > 0) {
        // Fade up quickly so the face is readable for most of the run-on.
        setActorOpacity(receiverMesh, Math.min(1, (1 - receiverIntro) * 2.4));
    } else {
        setActorOpacity(receiverMesh, receiverMesh.visible ? 1 : 0);
    }
    if (throwerMesh.visible) {
        setActorOpacity(throwerMesh, 1);
        if (loadIntro > 0) {
            const appear = 1 - loadIntro;
            const easedAppear = appear * appear * (3 - 2 * appear);
            // Disc follows the rise; keep fully opaque once mostly emerged.
            setDiscOpacity(easedAppear > 0.35 ? 1 : easedAppear / 0.35);
        }
    }
    if (helperLabel.visible) {
        const helperAppear =
            loadIntro > 0
                ? Math.max(0, (1 - loadIntro) * (1 - loadIntro) * (3 - 2 * (1 - loadIntro)))
                : 1;
        helperLabel.material.opacity = helperAppear;
    }

    throwerShadow(throwerMesh, 1 - loadIntro);
    receiverShadow(receiverMesh, 1 - receiverIntro);

    const range = logic.goodPowerRange(game);
    const targetPower = throwing
        ? game.lockedPower != null
            ? game.lockedPower
            : game.power
        : miss
          ? 0
          : game.power;
    if (dt > 0) {
        if ((aiming && game.charging) || throwing) {
            meterVisualPower = targetPower;
        } else {
            meterVisualPower = THREE.MathUtils.damp(meterVisualPower, targetPower, 5.5, dt);
            if (meterVisualPower < 0.004) {
                meterVisualPower = 0;
            }
        }
    }
    const syncMeterFill = (power) => {
        const fill = Math.max(0.001, power);
        meterFill.scale.y = fill * METER_HEIGHT;
        meterFill.position.y = (fill * METER_HEIGHT) / 2;
        meterGoodMin.position.y = range.min * METER_HEIGHT;
        meterGoodMax.position.y = range.max * METER_HEIGHT;
    };
    const placeMeterOnGround = () => {
        // Fixed screen-right of the thrower — don't orbit with body yaw.
        meterGroup.rotation.set(0, 0, 0);
        meterGroup.position.set(
            throwerWorld.x + METER_SIDE,
            0.02,
            throwerWorld.z + METER_FORWARD
        );
    };
    if (aiming) {
        meterGroup.visible = true;
        // Grow in from the bottom (group origin is at the base).
        const grow = meterIntro * meterIntro * (3 - 2 * meterIntro);
        meterGroup.scale.set(1, Math.max(0.001, grow), 1);
        placeMeterOnGround();
        syncMeterFill(meterVisualPower);
    } else if (throwing || miss) {
        meterGroup.visible = true;
        meterGroup.scale.set(1, 1, 1);
        placeMeterOnGround();
        syncMeterFill(meterVisualPower);
    } else {
        meterGroup.visible = false;
    }

    if (scoreboardDirty) {
        paintScoreboard();
    }
    // Only beside the opening throw of a run — hide once a streak starts.
    const showScoreboard =
        throwerMesh.visible &&
        game.streak === 0 &&
        (aiming || throwing || miss) &&
        loadIntro < 0.85;
    if (showScoreboard) {
        const grow = aiming
            ? meterIntro * meterIntro * (3 - 2 * meterIntro)
            : 1;
        const boardGrow = Math.max(0.001, grow);
        scoreboard.visible = true;
        if (isPortrait) {
            // Mobile: float the board above the thrower so it stays on-screen.
            scoreboard.position.set(
                throwerWorld.x,
                SCOREBOARD_MOBILE_BASE_Y + SCOREBOARD_HEIGHT * 0.5 * boardGrow,
                throwerWorld.z
            );
        } else {
            scoreboard.position.set(
                throwerWorld.x + SCOREBOARD_SIDE,
                0.2 + SCOREBOARD_HEIGHT * 0.5 * boardGrow,
                throwerWorld.z + METER_FORWARD
            );
        }
        const boardScale = isPortrait ? 0.93 : 0.87;
        scoreboard.scale.set(boardScale, boardScale * boardGrow, 1);
        scoreboard.up.set(0, 1, 0);
        scoreboard.lookAt(cameraPos.x, scoreboard.position.y, cameraPos.z);
        scoreboard.material.opacity =
            loadIntro > 0
                ? Math.max(0, (1 - loadIntro) * (1 - loadIntro) * (3 - 2 * (1 - loadIntro)))
                : 1;
    } else {
        scoreboard.visible = false;
    }

    // Helper until the first successful catch — stays through throws and misses.
    if (caught) {
        showFirstThrowHelper = false;
    }
    if (showFirstThrowHelper && throwerMesh.visible && !caught) {
        helperLabel.visible = true;
        const labelOffset = isPortrait ? 4.5 : camBack * 0.29;
        helperLabel.position.set(throwerWorld.x + 0.45, 0.5, throwerWorld.z - dir * labelOffset);
        helperLabel.up.set(0, 1, 0);
        helperLabel.lookAt(cameraPos.x, helperLabel.position.y, cameraPos.z);
    } else {
        helperLabel.visible = false;
    }

    syncStreakMesh(game.streak);
    if (streakMesh && throwerMesh.visible && game.streak > 0 && !caught) {
        streakMesh.visible = true;
        if (dt > 0) {
            streakAnim = Math.min(1, streakAnim + dt * 3.2);
        }
        const pop = streakAnim * streakAnim * (3 - 2 * streakAnim);
        const rise = 0.55 + pop * 0.6;
        // Use the space vacated by the leaderboard on narrow screens.
        streakMesh.position.set(
            throwerWorld.x - (isPortrait ? 0 : METER_SIDE * 0.82),
            rise + (isPortrait ? 2.75 : 0),
            throwerWorld.z
        );
        streakMesh.lookAt(cameraPos.x, streakMesh.position.y, cameraPos.z);
        streakMesh.scale.setScalar(Math.max(0.001, 0.15 + pop * 0.85));
    } else if (streakMesh) {
        streakMesh.visible = false;
    }

    const back = -dir * camBack;
    resetCam.set(throwerWorld.x + camSide, isPortrait ? 4.25 : 3.25, throwerWorld.z + back);
    resetLook.set(throwerWorld.x + lookX, isPortrait ? 2.1 : 1.62, throwerWorld.z + dir * 10);
    if (throwing || caught) {
        // Sweep slightly to the outside of the bank and settle behind the catch.
        const arc = game.disc.height;
        const destination = willCatch || caught ? fieldToWorld(game.receiver.x, game.receiver.y, 0) : landingWorld;
        const travel = smoothstep(0, 0.94, flight);
        desiredCam.copy(resetCam);
        desiredCam.z += (destination.z - throwerWorld.z) * travel;
        desiredCam.x += arc * (isPortrait ? 1 : 4);
        desiredCam.y += arc * 2;
        desiredLook.copy(resetLook);
        desiredLook.z += (destination.z - throwerWorld.z) * travel;
        desiredLook.x += arc * (isPortrait ? -1 : 3);
        desiredLook.y += arc * 3;
    } else if (miss) {
        // Miss: hold the end-of-throw framing, then pan back to thrower aiming framing.
        if (game.resultT < MISS_PAUSE) {
            desiredCam.copy(missHoldCam);
            desiredLook.copy(missHoldLook);
        } else {
            const panT = Math.min(1, (game.resultT - MISS_PAUSE) / MISS_PAN);
            const eased = panT * panT * (3 - 2 * panT);
            desiredCam.lerpVectors(missHoldCam, resetCam, eased);
            desiredLook.lerpVectors(missHoldLook, resetLook, eased);
        }
    } else {
        desiredCam.copy(resetCam);
        desiredLook.copy(resetLook);
    }
}

function updateCamera(dt) {
    const miss = game.state === "result" && game.result !== "caught";
    const missHold = miss && game.resultT < MISS_PAUSE;
    const missPan = miss && game.resultT >= MISS_PAUSE;
    // Follow miss pan keyframes directly so we don't lag then catch-up/dip at the end.
    if (missHold || missPan) {
        cameraPos.copy(desiredCam);
        cameraLook.copy(desiredLook);
    } else {
        const rate = catchTurn > 0.55 ? 0.0000008 : 0.0018;
        const ease = 1 - Math.pow(rate, dt);
        cameraPos.lerp(desiredCam, ease);
        cameraLook.lerp(desiredLook, ease);
    }
    camera.position.copy(cameraPos);
    camera.lookAt(cameraLook);
    sun.target.position.set(0, 0, cameraPos.z - camBack);
    sun.position.z = sun.target.position.z - 9;
    seaside.follow(cameraPos.z, elapsed);
}

function resize() {
    const stage = canvas.parentElement;
    const rect = stage ? stage.getBoundingClientRect() : canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const portrait = width / height < 1.1;
    isPortrait = portrait;
    camSide = portrait ? 0.46 : CAM_SIDE;
    lookX = portrait ? 0.46 : LOOK_X;
    camBack = portrait ? Math.max(15, 8 / camera.aspect) : Math.max(11.25, 17.6 / camera.aspect);
    camera.fov = portrait ? 40 : 42;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    seaside.resize(camera.aspect);
    if (elapsed) {
        placeActors(elapsed, 0);
        cameraPos.copy(desiredCam);
        cameraLook.copy(desiredLook);
        camera.position.copy(cameraPos);
        camera.lookAt(cameraLook);
    }
}

let lastTime = 0;
let elapsed = 0;
let receiverIntro = 1;
let meterIntro = 0;
let meterVisualPower = 0;
let catchTurn = 0;
let openTurn = 0;
let loadIntro = 1;
let faceCameraIdle = true;
let receiverFaceYaw = 0;
let prevGameState = game.state;

function recycleCatcherAsThrower(catcherX, catcherY) {
    const before = fieldToWorld(catcherX, catcherY, 0);
    const after = fieldToWorld(logic.THROWER_START.x, logic.THROWER_START.y, 0);
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    seaside.advance(dz);
    cameraPos.x += dx;
    cameraPos.z += dz;
    cameraLook.x += dx;
    cameraLook.z += dz;
    desiredCam.x += dx;
    desiredCam.z += dz;
    desiredLook.x += dx;
    desiredLook.z += dz;
    missHoldCam.x += dx;
    missHoldCam.z += dz;
    missHoldLook.x += dx;
    missHoldLook.z += dz;
    const previousThrower = throwerMesh;
    throwerMesh = receiverMesh;
    receiverMesh = previousThrower;
    showActor(throwerMesh);
    showActor(receiverMesh);
    setActorOpacity(throwerMesh, 1);
    setActorOpacity(receiverMesh, 0);
    setDiscOpacity(1);
    receiverIntro = 1;
    meterIntro = 0;
    meterVisualPower = 0;
    catchTurn = 1;
    receiverFaceYaw = 0;
    showFirstThrowHelper = false;
    streakAnim = 0;
}

function frame(now) {
    if (!lastTime) {
        lastTime = now;
    }
    let dt = (now - lastTime) / 1000;
    lastTime = now;
    if (dt > 0.05) {
        dt = 0.05;
    }
    elapsed += dt;
    const catcherX = game.receiver.x;
    const catcherY = game.receiver.y;
    logic.update(game, dt);
    if (
        prevGameState === "throwing" &&
        game.state === "result" &&
        game.result === "caught"
    ) {
        if (clearPlayerAfterNextThrow) {
            clearLeaderboardPlayer();
        }
        if (scoresApi && game.streak === 1) {
            Promise.resolve(scoresApi.ensureRun()).catch(function (err) {
                console.warn("ultimate start-run failed", err);
            });
        }
        // Start the next throw setup immediately so the turn, meter, and
        // new receiver intro all run together.
        logic.continueFromCatch(game);
        recycleCatcherAsThrower(catcherX, catcherY);
    } else if (
        prevGameState === "throwing" &&
        game.state === "result" &&
        game.result !== "caught"
    ) {
        missHoldCam.copy(cameraPos);
        missHoldLook.copy(cameraLook);
        if (clearPlayerAfterNextThrow) {
            clearLeaderboardPlayer();
        }
        if (game.lastScore > 0) {
            handleFinishedRun(game.lastScore).catch(function (err) {
                console.warn("ultimate score submit failed", err);
            });
        } else if (scoresApi) {
            scoresApi.clearRun();
        }
    }
    prevGameState = game.state;
    if (loadIntro > 0) {
        // Match #content fade-in (1.5s) from main.css.
        loadIntro = Math.max(0, loadIntro - dt / 1.5);
        const turnProgress = 1 - loadIntro;
        const eased = turnProgress * turnProgress * (3 - 2 * turnProgress);
        meterIntro = eased;
        receiverIntro = 1 - eased;
    } else if (catchTurn > 0) {
        catchTurn = Math.max(0, catchTurn - dt * 1.15);
        const turnProgress = 1 - catchTurn;
        const eased = turnProgress * turnProgress * (3 - 2 * turnProgress);
        meterIntro = eased;
        receiverIntro = 1 - eased;
    }
    if (openTurn > 0) {
        openTurn = Math.max(0, openTurn - dt * 1.15);
    }
    if (idleReturnTurn > 0) {
        idleReturnTurn = Math.max(0, idleReturnTurn - dt * 1.15);
    }
    const readyForPassiveIdle =
        game.state === "aiming" &&
        !game.charging &&
        openTurn <= 0 &&
        catchTurn <= 0 &&
        idleReturnTurn <= 0 &&
        loadIntro <= 0;
    if (!readyForPassiveIdle || faceCameraIdle) {
        lastActiveAt = elapsed;
    } else if (elapsed - lastActiveAt >= PASSIVE_IDLE_DELAY) {
        beginPassiveCameraIdle();
    }
    updateMeter();
    placeActors(elapsed, dt);
    updateCamera(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
}

function onPointerCancel() {
    logic.cancelCharge(game);
}

const hitProj = new THREE.Vector3();
const hitScreen = { x: 0, y: 0 };

function projectWorldToClient(x, y, z, target) {
    hitProj.set(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    target.x = (hitProj.x * 0.5 + 0.5) * rect.width + rect.left;
    target.y = (-hitProj.y * 0.5 + 0.5) * rect.height + rect.top;
    return hitProj.z > -1 && hitProj.z < 1;
}

function isThrowControlHit(clientX, clientY) {
    if (game.state !== "aiming" || catchTurn > 0 || loadIntro > 0 || !throwerMesh.visible) {
        return false;
    }
    const points = [
        {
            x: throwerWorld.x,
            y: ACTOR_HOVER + BODY_CENTER,
            z: throwerWorld.z,
            radius: 88
        },
        {
            x: throwerWorld.x,
            y: ACTOR_HOVER + 0.4,
            z: throwerWorld.z,
            radius: 72
        }
    ];
    if (meterGroup.visible) {
        points.push(
            {
                x: meterGroup.position.x,
                y: meterGroup.position.y + METER_HEIGHT * 0.35,
                z: meterGroup.position.z,
                radius: 64
            },
            {
                x: meterGroup.position.x,
                y: meterGroup.position.y + METER_HEIGHT * 0.75,
                z: meterGroup.position.z,
                radius: 64
            }
        );
    }
    for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (!projectWorldToClient(p.x, p.y, p.z, hitScreen)) {
            continue;
        }
        const dx = clientX - hitScreen.x;
        const dy = clientY - hitScreen.y;
        if (dx * dx + dy * dy <= p.radius * p.radius) {
            return true;
        }
    }
    return false;
}

function onPointerDown(event) {
    if (event.target.closest && event.target.closest("a")) {
        return;
    }
    if (nameModal && !nameModal.hidden) {
        return;
    }
    if (catchTurn > 0 || loadIntro > 0) {
        return;
    }
    if (!isThrowControlHit(event.clientX, event.clientY)) {
        return;
    }
    if (logic.beginCharge(game)) {
        markUserActive();
        if (faceCameraIdle) {
            faceCameraIdle = false;
            openTurn = 1 - idleReturnTurn;
            idleReturnTurn = 0;
        }
        event.preventDefault();
        try {
            canvas.setPointerCapture(event.pointerId);
        } catch (err) {
            // Ignore capture failures on unsupported targets.
        }
    }
}

function onPointerUp(event) {
    if (event.target.closest && event.target.closest("a")) {
        return;
    }
    if (logic.startThrow(game)) {
        event.preventDefault();
    }
}

function onPointerMove(event) {
    if (game.charging) {
        return;
    }
    canvas.style.cursor = isThrowControlHit(event.clientX, event.clientY)
        ? "pointer"
        : "default";
}

resize();
updateMeter();
placeActors(0);
cameraPos.copy(desiredCam);
cameraLook.copy(desiredLook);
camera.position.copy(cameraPos);
camera.lookAt(cameraLook);
canvas.addEventListener("pointerdown", onPointerDown);
canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", onPointerCancel);
canvas.addEventListener("pointermove", onPointerMove);
window.addEventListener("resize", resize);
if (window.ResizeObserver) {
    new ResizeObserver(resize).observe(canvas.parentElement || canvas);
}
requestAnimationFrame(frame);
