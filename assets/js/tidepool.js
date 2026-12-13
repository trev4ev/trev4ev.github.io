import * as THREE from "three";

const ivory = 0xfff3d9;
const ink = 0x321e23;
const up = new THREE.Vector3(0, 1, 0);
const sphere = new THREE.SphereGeometry(1, 24, 16);

function part(parent, geometry, color, x, y, z) {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.62 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
}

function oval(parent, color, x, y, z, w, h, d) {
    const mesh = part(parent, sphere, color, x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
}

function lathe(profile) {
    return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40);
}

export function makePuffer(center, orange) {
    const skin = orange ? 0xff882c : 0x46ced1;
    const accent = orange ? 0x028993 : 0xff604d;
    const group = new THREE.Group();
    const head = new THREE.Group();
    head.position.y = center;
    group.add(head);
    const rig = group.userData;
    rig.eyes = [];
    rig.head = head;
    oval(head, skin, 0, 0, 0, 1.14, 1.08, 1.12);
    oval(head, ivory, 0, -0.48, 0.32, 0.97, 0.65, 0.84);

    // Rounded quills leave the eyes and headband clear.
    const quill = lathe([[0.17, 0], [0.15, 0.1], [0.065, 0.26], [0.04, 0.28], [0, 0.29]]);
    for (const [height, count] of [[1, 1], [0.83, 6], [0.08, 12], [-0.35, 10]]) {
        for (let i = 0; i < count; i++) {
            const a = i * Math.PI * 2 / count;
            const radius = Math.sqrt(1 - height * height);
            const normal = new THREE.Vector3(Math.sin(a) * radius, height, Math.cos(a) * radius);
            if (height < 0.5 && normal.z > 0.45) continue;
            const spike = part(head, quill, orange ? 0xff9b43 : 0x24abbc, 0, 0, 0);
            spike.position.copy(normal).multiplyScalar(1.035);
            spike.quaternion.setFromUnitVectors(up, normal);
            if (height < 0) spike.scale.setScalar(0.75);
        }
    }
    const band = new THREE.Group();
    head.add(band);
    band.rotation.z = orange ? 0.075 : -0.075;
    part(band, lathe([[1, 0.37], [1.11, 0.39], [1.12, 0.43], [1, 0.66],
        [0.96, 0.69], [0.85, 0.68]]), accent, 0, 0, 0);
    part(band, lathe([[1.092, 0.5], [1.057, 0.568]]), ivory, 0, 0, 0);

    for (const sign of [-1, 1]) {
        const eye = oval(head, ink, sign * 0.39, 0.09, 1.037, 0.155, 0.2, 0.095);
        eye.rotation.y = sign * 0.35;
        oval(eye, 0xffffff, -0.28, 0.4, 0.89, 0.26, 0.2, 0.2);
        rig.eyes.push(eye);
        oval(head, 0xff8270, sign * 0.63, -0.135, 0.92, 0.14, 0.065, 0.04)
            .rotation.y = sign * 0.6;
        const side = sign < 0 ? "left" : "right";
        const foot = new THREE.Group();
        group.add(foot);
        rig[side + "Foot"] = foot;
        oval(foot, ivory, 0, -0.135, 0.03, 0.33, 0.12, 0.46);
        oval(foot, accent, 0, -0.04, 0.02, 0.32, 0.235, 0.44);
        oval(foot, accent, 0, 0.09, -0.09, 0.285, 0.21, 0.27);
        oval(foot, ivory, 0, -0.07, 0.3, 0.26, 0.155, 0.17);
        for (const z of [0.09, 0.18]) {
            oval(foot, ivory, 0, 0.2 - z * 0.26, z, 0.15, 0.022, 0.028);
        }
        rig[side + "Leg"] = part(group, new THREE.CylinderGeometry(0.16, 0.17, 0.7, 12), skin, 0, 0, 0);
        const fin = new THREE.Group();
        group.add(fin);
        rig[side + "Arm"] = fin;
        oval(fin, skin, 0, 0, 0, 1, 0.215, 0.27);
        oval(head, skin, sign * 0.16, 0, -1.2, 0.22, 0.36, 0.16).rotation.z = -sign * 0.5;
    }
    const smile = part(head, new THREE.TorusGeometry(0.115, 0.032, 8, 20, Math.PI),
        ink, 0, -0.09, 1.111);
    smile.rotation.z = Math.PI;
    return group;
}

export function animatePuffer(mesh, time, stretch) {
    const { head, eyes, leftArm, rightArm } = mesh.userData;
    const breath = stretch + Math.sin(time * 2.7) * 0.018;
    head.scale.set(1 - breath / 2, 1 + breath, 1 - breath / 2);
    const blink = Math.min(1, Math.abs(time % 3.75 - 2.5) * 11);
    for (const eye of eyes) eye.scale.y = 0.02 + 0.18 * blink;
    for (const arm of [leftArm, rightArm]) {
        const p = arm.position;
        const side = Math.sign(p.x);
        // Stretch each fin from its shoulder to the animated hand target.
        const dx = Math.abs(p.x) - 0.78;
        const dy = p.y - head.position.y;
        arm.rotation.order = "YXZ";
        arm.rotation.y = -side * Math.atan2(p.z, dx);
        arm.rotation.z = side * Math.atan2(dy, Math.hypot(dx, p.z));
        const length = Math.hypot(dx, dy, p.z);
        const fin = arm.children[0];
        fin.position.x = -side * length * 0.4;
        fin.scale.x = length * 0.6 + 0.22;
    }
}

export function makeDisc() {
    const disc = new THREE.Group();
    part(disc, lathe([[0, -0.03], [0.51, -0.03], [0.54, -0.1], [0.6, -0.1],
        [0.625, -0.04], [0.61, 0.04], [0.555, 0.082], [0, 0.082]]), 0xff5725, 0, 0, 0);
    part(disc, new THREE.CylinderGeometry(0.54, 0.55, 0.018, 48), ivory, 0, 0.083, 0);
    const gold = 0xff9a0a;
    part(disc, new THREE.CylinderGeometry(0.17, 0.17, 0.01, 32), gold, 0, 0.095, 0);
    for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        const ray = part(disc, new THREE.ConeGeometry(0.055, 0.15, 4), gold,
            Math.sin(a) * 0.29, 0.099, Math.cos(a) * 0.29);
        ray.rotation.order = "YXZ";
        ray.rotation.set(Math.PI / 2, a, 0);
        ray.scale.z = 0.1;
    }
    return disc;
}

// Sample the actual flight in world space so the wake follows the bank and
// catch assist. Two ribbons taper to nothing over the last 140 ms.
export function makeWake(scene) {
    const samples = [];
    const ribbons = [-1, 1].map(() => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(32 * 6), 3));
        const indices = [];
        for (let i = 0; i < 62; i += 2) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
        geometry.setIndex(indices);
        const ribbon = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
            color: ivory, side: THREE.DoubleSide, transparent: true, depthWrite: false
        }));
        ribbon.frustumCulled = false;
        scene.add(ribbon);
        return ribbon;
    });
    return (time, position, strength) => {
        if (!strength) samples.length = 0;
        else samples.unshift({ time, position: position.clone() });
        while (samples.length > 32 || (samples.length && time - samples.at(-1).time > 0.14)) {
            samples.pop();
        }
        ribbons.forEach((ribbon, index) => {
            ribbon.visible = samples.length > 1;
            if (!ribbon.visible) return;
            const buffer = ribbon.geometry.attributes.position;
            ribbon.material.opacity = strength;
            samples.forEach(({ time: t, position: p }, i) => {
                const width = 0.075 * (1 - (time - t) / 0.14);
                const x = p.x + (index ? 1 : -1) * (0.54 + (time - t) * 2);
                buffer.setXYZ(i * 2, x - width, p.y - width, p.z);
                buffer.setXYZ(i * 2 + 1, x + width, p.y + width, p.z);
            });
            buffer.needsUpdate = true;
            ribbon.geometry.setDrawRange(0, (samples.length - 1) * 6);
        });
    };
}
