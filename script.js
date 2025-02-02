// Initialize the Three.js scene as before
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  75, window.innerWidth / window.innerHeight, 0.1, 1000
);

const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('scene'),
  antialias: true
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0xffffff); // white background

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// Create 5 black cubes (existing content)
const geometry = new THREE.BoxGeometry();
const material = new THREE.MeshBasicMaterial({ color: 0x000000 });

const cubes = [];
for (let i = 0; i < 5; i++) {
  const cube = new THREE.Mesh(geometry, material);
  cube.position.x = (i - 2) * 2.5;
  scene.add(cube);
  cubes.push(cube);
}

camera.position.z = 10;

// Create a group to hold the multiplayer persistent squares
const squaresGroup = new THREE.Group();
scene.add(squaresGroup);

// Function to update squares in the scene based on persistent records
function renderSquares(records) {
  // Clear previous squares
  while (squaresGroup.children.length) {
    const child = squaresGroup.children[0];
    squaresGroup.remove(child);
  }
  
  if (records.length > 0) {
    // Calculate available width on screen at z=0 (object plane) using camera properties
    const fovRadians = camera.fov * Math.PI / 180;
    const distance = Math.abs(camera.position.z - 0); // objects at z=0
    const halfHeight = Math.tan(fovRadians / 2) * distance;
    const availableWidth = halfHeight * camera.aspect * 2; // full width visible at z=0

    // Determine spacing so that all squares fit on screen with margin (using records.length + 1 to provide padding on boundaries)
    const spacing = availableWidth / (records.length + 1);

    // Create squares and align them in a horizontal line
    records.forEach((record, index) => {
      const squareGeometry = new THREE.PlaneGeometry(1, 1);
      const squareMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
      const square = new THREE.Mesh(squareGeometry, squareMaterial);
      // Position squares with calculated spacing centered within available width
      square.position.x = -availableWidth / 2 + spacing * (index + 1);
      square.position.y = -3; // below cubes
      squaresGroup.add(square);
    });
  }
}

// Animation loop for Three.js scene
function animate() {
  requestAnimationFrame(animate);
  
  // Rotate cubes with varying speeds
  cubes.forEach((cube, index) => {
    cube.rotation.x += 0.01 * (index + 1);
    cube.rotation.y += 0.01 * (index + 1);
  });
  
  // Apply similar rotation to all squares to maintain consistent 'physics and movement'
  squaresGroup.children.forEach((square) => {
    square.rotation.x += 0.01;
    square.rotation.y += 0.01;
  });
  
  renderer.render(scene, camera);
}

animate();

// ---- Multiplayer Persistent Records and Action Cooldown Logic ----

// Connect to the multiplayer room via WebsimSocket
const room = new WebsimSocket();

// Utility: Get cooldown timestamp key for localStorage
const COOLDOWN_KEY = 'lastActionTimestamp';
const COOLDOWN_PERIOD = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

// UI Elements
const addBtn = document.getElementById('addBtn');
const takeBtn = document.getElementById('takeBtn');
const cooldownDisplay = document.getElementById('cooldownDisplay');

// Check if user action is in cooldown and update UI accordingly
function checkCooldown() {
  const lastAction = parseInt(localStorage.getItem(COOLDOWN_KEY), 10) || 0;
  const now = Date.now();
  const remaining = COOLDOWN_PERIOD - (now - lastAction);
  if (remaining > 0) {
    // Disable buttons and show remaining time
    addBtn.disabled = true;
    takeBtn.disabled = true;
    const hours = Math.floor(remaining / (1000 * 60 * 60));
    const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((remaining % (1000 * 60)) / 1000);
    cooldownDisplay.textContent = `Next action available in ${hours}h ${minutes}m ${seconds}s`;
  } else {
    // Enable buttons
    addBtn.disabled = false;
    takeBtn.disabled = false;
    cooldownDisplay.textContent = 'You can take an action now!';
  }
}

// Call checkCooldown every second to update the countdown
setInterval(checkCooldown, 1000);
checkCooldown();

// Function to update the squares group from the persistent collection
function updateSquares(records) {
  // records is an array of square records
  renderSquares(records);
}

// Subscribe to changes in the "square" collection (persistent records)
room.collection('square').subscribe(updateSquares);

// When the room is connected and records are loaded, update the scene
// (In case records were loaded before subscription)
const initialSquares = room.collection('square').getList();
if (initialSquares) {
  renderSquares(initialSquares);
}

// Handler for "Add Square" action
addBtn.addEventListener('click', async () => {
  // Check cooldown first (should be already disabled if within period)
  const lastAction = parseInt(localStorage.getItem(COOLDOWN_KEY), 10) || 0;
  if (Date.now() - lastAction < COOLDOWN_PERIOD) return;
  
  try {
    // Create a record of type "square" which represents a black square in the scene.
    await room.collection('square').create({
      // Optionally you could include additional data if needed
      note: 'Added a black square',
    });
    // Set cooldown timestamp
    localStorage.setItem(COOLDOWN_KEY, Date.now().toString());
  } catch (e) {
    console.error('Error adding square:', e);
  }
});

// Handler for "Take Square" action
takeBtn.addEventListener('click', async () => {
  // Check cooldown first
  const lastAction = parseInt(localStorage.getItem(COOLDOWN_KEY), 10) || 0;
  if (Date.now() - lastAction < COOLDOWN_PERIOD) return;
  
  // Identify a square record created by the current user
  const clientUsername = room.party.client.username;
  const userSquares = room.collection('square').filter({ username: clientUsername }).getList();
  
  if (userSquares.length === 0) {
    alert("You don't have any square to take!");
    return;
  }
  
  try {
    // Delete the most recent square (records are in descending order)
    const squareToDelete = userSquares[0];
    await room.collection('square').delete(squareToDelete.id);
    // Set cooldown timestamp
    localStorage.setItem(COOLDOWN_KEY, Date.now().toString());
  } catch (e) {
    console.error('Error taking square:', e);
  }
});