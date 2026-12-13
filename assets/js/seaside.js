import * as THREE from "three";

function paint(width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

// Paint distant scenery once, so the little ripples don't cost a draw call each.
function panorama(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 410);
    sky.addColorStop(0, "#92dce9");
    sky.addColorStop(0.63, "#ffebce");
    sky.addColorStop(1, "#ffbe91");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 2048, 416);
    const glow = ctx.createRadialGradient(1420, 299, 48, 1420, 299, 260);
    glow.addColorStop(0, "#fffbd6");
    glow.addColorStop(1, "#ffda9300");
    ctx.fillStyle = glow;
    ctx.fillRect(1100, 0, 600, 410);
    function ellipse(x, y, w, h, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ellipse(1420, 299, 54, 54, "#fffde7");
    for (const [x, y, size] of [[136, 155, 1], [870, 245, 0.6], [1180, 112, 0.8],
        [1770, 215, 1.3], [480, 300, 0.55]]) {
        for (const [offset, radius] of [[-72, 31], [-25, 55], [32, 38], [76, 20]]) {
            ellipse(x + offset * size, y, radius * size, radius * size * 0.8, "#fff7e4");
        }
        ellipse(x, y + 14 * size, 142 * size, 15 * size, "#fff7e4");
    }
    for (const [x, y, s] of [[1280, 245, 1], [1318, 220, 0.7], [1225, 262, 0.6]]) {
        ctx.strokeStyle = "#77665c";
        ctx.lineWidth = 3 * s;
        ctx.beginPath();
        ctx.moveTo(x - 16 * s, y - 5 * s);
        ctx.quadraticCurveTo(x - 4 * s, y - 7 * s, x, y);
        ctx.quadraticCurveTo(x + 6 * s, y - 10 * s, x + 15 * s, y - 9 * s);
        ctx.stroke();
    }
    for (const x of [50, 575, 1680, 2100]) {
        ellipse(x, 425, 175, 82, "#89b5b4");
        ellipse(x - 145, 420, 118, 53, "#89b5b4");
        ellipse(x + 90, 422, 180, 46, "#609da3");
    }
    const water = ctx.createLinearGradient(0, 410, 0, 670);
    water.addColorStop(0, "#4bacbf");
    water.addColorStop(1, "#7be2d9");
    ctx.fillStyle = water;
    ctx.fillRect(0, 410, 2048, 614);
    for (let i = 0; i < 420; i++) {
        const y = 412 + (i * 53 % 230);
        ellipse(i * 793 % 2048, y, 5 + i % 28, 1.5, "#e3ffff66");
        if (i < 80) ellipse(1350 + i * 47 % 140, y, 12 + i % 26, 2, "#fff5cbbf");
    }
    for (let x = 1740; x < 2100; x += 65) {
        ctx.fillStyle = "#915d45";
        ctx.fillRect(x, 382, 15, 92);
        ctx.fillStyle = "#ffc485";
        ctx.fillRect(x, 382, 15, 5);
    }
    ctx.fillStyle = "#ab6950";
    ctx.fillRect(1718, 411, 330, 15);
    ctx.fillStyle = "#ffd899";
    ctx.fillRect(1718, 406, 330, 5);
}

function court(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 1024, 0);
    gradient.addColorStop(0, "#ffe3a4");
    gradient.addColorStop(0.45, "#a2dfcc");
    gradient.addColorStop(1, "#58bdb7");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1024, 2048);
    ctx.strokeStyle = "#fffce2";
    ctx.lineWidth = 4;
    ctx.strokeRect(40, -10, 944, 2068);
    for (const y of [320, 1024, 1728]) {
        ctx.beginPath();
        ctx.moveTo(40, y);
        ctx.lineTo(984, y);
        ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(512, 1024, 155, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 180000; i++) {
        ctx.fillStyle = i % 2 ? "#ffffff22" : "#21535214";
        ctx.fillRect(Math.random() * 1024, Math.random() * 2048, 1.4, 1.4);
    }
}

export function makeContactShadow(scene) {
    const map = paint(64, 64, ctx => {
        const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        fade.addColorStop(0, "#143437");
        fade.addColorStop(1, "#14343700");
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, 64, 64);
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.9),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);
    return (actor, opacity) => {
        const { x, y, z } = actor.position;
        shadow.position.set(x, 0.015, z);
        shadow.material.opacity = actor.visible ? opacity * 0.42 / (1 + Math.abs(y)) : 0;
    };
}

export function addSeaside(scene) {
    const sky = paint(2048, 1024, panorama);
    scene.background = sky;
    const map = paint(1024, 2048, court);
    map.anisotropy = 4;
    map.wrapT = THREE.RepeatWrapping;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(52, 104),
        new THREE.MeshStandardMaterial({ map, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -4;
    ground.receiveShadow = true;
    scene.add(ground);

    const rail = new THREE.Shape();
    rail.moveTo(-26, 0);
    rail.lineTo(-26, 0.44);
    for (let x = -26; x < 26; x += 2) {
        rail.bezierCurveTo(x + 0.55, 0.44, x + 0.55, 1.45, x + 1.38, 1.02);
        rail.bezierCurveTo(x + 0.95, 0.95, x + 1.33, 0.44, x + 2, 0.44);
    }
    rail.lineTo(26, 0);
    const waves = new THREE.Mesh(new THREE.ExtrudeGeometry(rail, {
        depth: 0.25, bevelSize: 0.06, bevelThickness: 0.08, curveSegments: 8
    }), new THREE.MeshStandardMaterial({ color: 0xfff1cf }));
    waves.position.z = -55.8;
    scene.add(waves);
    // The camera and players are rebased after every catch. Scroll the UVs
    // by the accumulated distance so the painted lines stay underfoot.
    let distance = 0;
    return {
        advance(dz) {
            distance += dz;
        },
        follow(z) {
            ground.position.z = z - 38;
            waves.position.z = ground.position.z - 51.8;
            map.offset.y = (distance - ground.position.z - 4) / 104;
        },
        resize(aspect) {
            sky.repeat.x = Math.min(1, aspect / 2);
            sky.offset.x = (1 - sky.repeat.x) * 0.76;
        }
    };
}
