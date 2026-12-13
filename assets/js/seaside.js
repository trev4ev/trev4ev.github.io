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

function court(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 1024, 0);
    gradient.addColorStop(0, "#f6d8aa");
    gradient.addColorStop(0.5, "#9bc9be");
    gradient.addColorStop(1, "#65a5aa");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1024, 2048);
    ctx.strokeStyle = "#fffce2";
    ctx.lineWidth = 6;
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

// One background pass. Coordinates run down from the top of the screen;
// the water starts at 28%, below the clouds and islands in the shore image.
function makeSky(scene) {
    const sky = new THREE.TextureLoader().load(new URL("../images/tidepool-coast.webp", import.meta.url).href);
    sky.colorSpace = THREE.SRGBColorSpace;
    const uniforms = {
        coast: { value: sky },
        time: { value: 0 },
        aspect: { value: 1 }
    };
    const material = new THREE.ShaderMaterial({
        depthWrite: false,
        uniforms,
        vertexShader: `
            varying vec2 screen;
            void main() {
                screen = vec2(uv.x, 1.0 - uv.y);
                gl_Position = vec4(position.xy, 1.0, 1.0);
            }`,
        fragmentShader: `
            uniform float time, aspect;
            uniform sampler2D coast;
            varying vec2 screen;

            float gull(vec2 p, float phase) {
                float x = abs(p.x);
                float flap = sin(phase) * 0.36;
                float wing = p.y + x * (0.8 + flap - 0.58 * x);
                return (1.0 - smoothstep(0.04, 0.15, abs(wing))) *
                       (1.0 - smoothstep(0.45, 1.0, x));
            }

            void main() {
                vec2 uv = vec2(0.95 + (screen.x - 0.95) * min(aspect / 1.54, 1.0), screen.y * 1.55);
                float sunset = 0.5 - 0.5 * cos(time * 0.082);
                vec2 sun = vec2(0.65, 0.194 + 0.072 * sunset);
                vec2 delta = (screen - sun) * vec2(aspect, 1.0);
                float sea = smoothstep(0.28, 0.35, screen.y);
                float ripple = sin(uv.y * 110.0 + time * 2.0 + sin(uv.x * 35.0 + time));
                uv.y += sea * (0.004 * ripple + 0.006 * sin(uv.x * 26.0 - time + uv.y * 50.0));
                uv.x += (1.0 - smoothstep(0.14, 0.26, screen.y)) * 0.047 * sin(time * 0.14);
                vec3 color = texture2D(coast, vec2(uv.x, 1.0 - uv.y)).rgb;
                float distanceToSun = length(delta);
                color += vec3(0.55, 0.32, 0.10) * exp(-9.0 * distanceToSun);
                color = mix(color, vec3(1.0, 0.98, 0.81), 1.0 - smoothstep(0.039, 0.043, distanceToSun));
                float sparkle = smoothstep(0.78, 1.0, ripple * sin(uv.y * 490.0 - time));
                color += vec3(1.0, 0.76, 0.45) * sea * (0.14 + 0.65 * sparkle) * exp(-15.0 * abs(delta.x));
                color *= mix(vec3(1.0), vec3(1.04, 0.88, 0.79), sunset);
                if (screen.y < 0.31) {
                    // Keep silhouettes below the bio on narrow displays.
                    float altitude = aspect < 1.1 ? 0.24 : 0.11;
                    vec2 flock = vec2(fract(0.47 + time * 0.032) * 1.4 - 0.2, altitude + 0.018 * sin(time * 0.53));
                    vec2 p = (screen - flock) * vec2(aspect, 1.0);
                    float birds = gull(p / 0.021, time * 4.0)
                        + gull((p - vec2(0.054, -0.025)) / 0.016, time * 4.5 + 1.0)
                        + gull((p - vec2(-0.042, 0.029)) / 0.014, time * 3.7);
                    float fade = aspect < 1.1 ? 1.0 : smoothstep(0.42, 0.53, screen.x);
                    color = mix(color, vec3(0.12, 0.087, 0.066), birds * fade);
                }
                gl_FragColor = vec4(color, 1.0);
                #include <colorspace_fragment>
            }`
    });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    backdrop.frustumCulled = false;
    // Let opaque court pixels reject the sky shader early.
    backdrop.renderOrder = 1;
    scene.add(backdrop);
    return uniforms;
}

export function addSeaside(scene) {
    const sky = makeSky(scene);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const map = paint(1024, 2048, court);
    map.anisotropy = 4;
    map.wrapT = THREE.RepeatWrapping;
    const grain = paint(256, 256, ctx => {
        const noise = ctx.createImageData(256, 256);
        for (let i = 0; i < noise.data.length; i += 4) {
            noise.data.fill(Math.random() * 255, i, i + 3);
            noise.data[i + 3] = 255;
        }
        ctx.putImageData(noise, 0, 0);
    });
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.repeat.set(24, 48);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(52, 104),
        new THREE.MeshStandardMaterial({ map, roughness: 0.86, bumpMap: grain, bumpScale: 0.028 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -4;
    ground.receiveShadow = true;
    scene.add(ground);

    // Extend the court to the horizon without stretching the painted markings.
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 104),
        new THREE.MeshStandardMaterial({ color: 0xa2c8bf, roughness: 1 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.02;
    scene.add(apron);
    const rail = new THREE.Shape();
    rail.moveTo(-40, 0);
    rail.lineTo(-40, 0.44);
    for (let x = -40; x < 40; x += 2) {
        rail.bezierCurveTo(x + 0.55, 0.44, x + 0.55, 1.45, x + 1.38, 1.02);
        rail.bezierCurveTo(x + 0.95, 0.95, x + 1.33, 0.44, x + 2, 0.44);
    }
    rail.lineTo(40, 0);
    const waves = new THREE.Mesh(new THREE.ExtrudeGeometry(rail, {
        depth: 0.25, bevelSize: 0.06, bevelThickness: 0.08, curveSegments: 8
    }), new THREE.MeshStandardMaterial({ color: 0xfff1cf }));
    waves.scale.set(3.3, 3.2, 3);
    const face = new THREE.Mesh(waves.geometry, new THREE.MeshStandardMaterial({ color: 0x549194 }));
    face.position.set(0, -0.15, 0.02);
    waves.add(face);
    scene.add(waves);
    // The camera and players are rebased after every catch. Scroll the UVs
    // by the accumulated distance so the painted lines stay underfoot.
    let distance = 0;
    return {
        advance(dz) {
            distance += dz;
        },
        follow(z, elapsed) {
            sky.time.value = reducedMotion.matches ? 0 : elapsed;
            ground.position.z = z - 38;
            apron.position.z = ground.position.z;
            waves.position.z = ground.position.z - 51.8;
            map.offset.y = (distance - ground.position.z - 4) / 104;
            grain.offset.y = map.offset.y * grain.repeat.y;
        },
        resize(aspect) {
            sky.aspect.value = aspect;
        }
    };
}
