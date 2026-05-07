document.addEventListener("DOMContentLoaded", () => {
    // --- 1. INITIALIZE LENIS SMOOTH SCROLL ---
    const lenis = new Lenis({
        duration: 1.5, // How long the scroll momentum lasts
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // Exponential ease-out
        smooth: true,
    });

    function raf(time) {
        lenis.raf(time);
        requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);

    // --- 2. THREE.JS SETUP ---
    const canvas = document.getElementById('webgl-canvas');
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x02020a, 0.0015);

    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
    const renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // --- 3. PARTICLES ---
    const particlesGeometry = new THREE.BufferGeometry();
    const particlesCount = 4000;
    const posArray = new Float32Array(particlesCount * 3);
    const colorsArray = new Float32Array(particlesCount * 3);

    const colorOrange = new THREE.Color(0xff8c00); 
    const colorBlue = new THREE.Color(0x3d9bff);   

    for(let i = 0; i < particlesCount * 3; i+=3) {
        const radius = 20 + Math.random() * 150;
        const theta = Math.random() * Math.PI * 2;
        posArray[i] = Math.cos(theta) * radius;    
        posArray[i+1] = Math.sin(theta) * radius;  
        posArray[i+2] = (Math.random() - 0.5) * 1500; 

        const mixedColor = Math.random() > 0.5 ? colorOrange : colorBlue;
        colorsArray[i] = mixedColor.r;
        colorsArray[i+1] = mixedColor.g;
        colorsArray[i+2] = mixedColor.b;
    }

    particlesGeometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    particlesGeometry.setAttribute('color', new THREE.BufferAttribute(colorsArray, 3));

    const particlesMaterial = new THREE.PointsMaterial({
        size: 1.5,
        vertexColors: true,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending
    });

    const particlesMesh = new THREE.Points(particlesGeometry, particlesMaterial);
    scene.add(particlesMesh);

    // --- 4. SMOOTH SCROLL TRACKING ---
    let scrollPercent = 0;
    
    // Listen to Lenis scroll events instead of native onscroll
    lenis.on('scroll', (e) => {
        // e.progress gives us a buttery smooth value between 0 and 1
        scrollPercent = e.progress; 
    });

    // --- 5. ANIMATION LOOP ---
    const clock = new THREE.Clock();

    const tick = () => {
        const elapsedTime = clock.getElapsedTime();

        // Smooth ambient rotation
        particlesMesh.rotation.z = elapsedTime * 0.03;

        // Ultra-smooth camera lerp based on Lenis scroll progress
        const targetZ = scrollPercent * -1200; 
        camera.position.z += (targetZ - camera.position.z) * 0.08; // 0.08 is the smoothing factor

        // Gentle camera sway
        camera.position.x = Math.sin(elapsedTime * 0.2) * 5;
        camera.position.y = Math.cos(elapsedTime * 0.2) * 5;

        renderer.render(scene, camera);
        window.requestAnimationFrame(tick);
    };

    tick();

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });
});