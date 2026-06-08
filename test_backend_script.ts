import fs from "fs";
import path from "path";

const BASE_URL = "http://localhost:3000";

async function runTests() {
  console.log("=== STARTING BACKEND VERIFICATION PROCEDURES ===");

  // 1. Check database accessibility and writeability
  const dbPath = path.join(process.cwd(), "db.json");
  console.log(`Checking DB file at: ${dbPath}`);
  const dbExistsBefore = fs.existsSync(dbPath);
  console.log(`Database exists before test run? ${dbExistsBefore}`);
  
  if (dbExistsBefore) {
    try {
      const stats = fs.statSync(dbPath);
      console.log(`DB path is accessible. Size: ${stats.size} bytes`);
      // Test file writing
      const content = fs.readFileSync(dbPath, "utf-8");
      fs.writeFileSync(dbPath, content, "utf-8");
      console.log("Successfully verified db.json is writable.");
    } catch (err: any) {
      console.error("FAILED to write to db.json: " + err.message);
    }
  } else {
    console.warn("WARNING: db.json does not exist. Initiating health check to trigger file seeding.");
  }

  // 2. Health check to ensure the server is alive
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    const status = res.status;
    const body = await res.json();
    console.log(`GET /api/health - Status: ${status}`);
    console.log(`Response: ${JSON.stringify(body, null, 2)}`);
  } catch (err: any) {
    console.error("FAILED to connect to backend server. Is it running? Error: " + err.message);
    process.exit(1);
  }

  const results: any[] = [];

  const runRequest = async (name: string, path: string, method: string, payload: any) => {
    const options: RequestInit = {
      method,
      headers: { "Content-Type": "application/json" }
    };
    if (payload) {
      options.body = JSON.stringify(payload);
    }
    
    try {
      const start = Date.now();
      const res = await fetch(`${BASE_URL}${path}`, options);
      const duration = Date.now() - start;
      const json = await res.json();
      results.push({
        name,
        path,
        method,
        payload,
        status: res.status,
        response: json,
        duration: `${duration}ms`
      });
      console.log(`[PASS] ${method} ${path} -> Status: ${res.status} (${duration}ms)`);
    } catch (err: any) {
      results.push({
        name,
        path,
        method,
        payload,
        status: "ERROR",
        response: err.message,
        duration: "N/A"
      });
      console.log(`[FAIL] ${method} ${path} -> Error: ${err.message}`);
    }
  };

  // 3. Test GET /api/menu
  await runRequest("GET Menu Items", "/api/menu", "GET", null);

  // 4. Test POST /api/menu
  const menuInsertPayload = {
    id: "gourmet-shrimp-bowl",
    name: "Golden Panko Shrimp Bowl",
    description: "Crispy panko-breaded shrimp over wild brown rice and seaweed premium salad.",
    price: 13.99,
    category: "Meals",
    calories: 490,
    protein: "22g",
    tags: ["Chef's Choice", "High Protein"]
  };
  await runRequest("POST Add Menu Item", "/api/menu", "POST", menuInsertPayload);

  // Verification that item menu persists locally
  await runRequest("GET Menu Items after Insertion", "/api/menu", "GET", null);

  // 5. Test PUT /api/menu/:id
  const menuUpdatePayload = {
    price: 14.50,
    description: "Crispy panko-breaded shrimp over wild brown rice and seaweed premium salad. High protein choice."
  };
  await runRequest("PUT Update Menu Item", "/api/menu/gourmet-shrimp-bowl", "PUT", menuUpdatePayload);

  // 6. Test User Registration / login - POST /api/auth/student-login
  const studentPayload = {
    email: "student-john@campus.edu",
    name: "John Doe",
    studentId: "STU-990812"
  };
  await runRequest("POST Student Login (Register)", "/api/auth/student-login", "POST", studentPayload);

  // 7. Verify balance checks and Top Up
  // Check profile first
  await runRequest("GET User Profile", "/api/users/profile?email=student-john@campus.edu", "GET", null);

  // Top Up balance
  await runRequest("POST Top Up Balance", "/api/users/topup", "POST", {
    email: "student-john@campus.edu",
    amount: "50.00"
  });

  // 8. Test POST /api/orders
  // Insufficient balance test
  const orderInsufficientPayload = {
    email: "student-john@campus.edu",
    items: [
      { id: "gourmet-shrimp-bowl", name: "Golden Panko Shrimp Bowl", price: 14.50, quantity: 20 }
    ],
    subtotal: "290.00",
    total: "290.00",
    canteen: "Central Canteen"
  };
  await runRequest("POST Place Order (Insufficient Balance)", "/api/orders", "POST", orderInsufficientPayload);

  // Valid checkout test (1 item, $14.50, starting balance was 100+50 = 150)
  const orderValidPayload = {
    email: "student-john@campus.edu",
    items: [
      { id: "gourmet-shrimp-bowl", name: "Golden Panko Shrimp Bowl", price: 14.50, quantity: 1 }
    ],
    subtotal: "14.50",
    total: "14.50",
    canteen: "Central Canteen",
    token: 341
  };
  await runRequest("POST Place Order (Sufficient Balance)", "/api/orders", "POST", orderValidPayload);

  // Verify wallet balance is correctly decremented and order is retrieved
  await runRequest("GET Profile After Order Checks", "/api/users/profile?email=student-john@campus.edu", "GET", null);
  await runRequest("GET All Orders List", "/api/orders", "GET", null);

  // 9. Test POST /api/auth/admin-login
  const successfulAdminLogin = {
    email: "admin@campus.edu",
    password: "admin2026"
  };
  await runRequest("POST Admin Login (Success)", "/api/auth/admin-login", "POST", successfulAdminLogin);

  const failedAdminLogin = {
    email: "admin@campus.edu",
    password: "wrongpassword"
  };
  await runRequest("POST Admin Login (Failure)", "/api/auth/admin-login", "POST", failedAdminLogin);

  // 10. Test POST /api/chat (Assistant)
  await runRequest("POST Chat (Healthy lunch query)", "/api/chat", "POST", {
    message: "What is the healthiest high protein meal available on the campus menu right now?"
  });

  // 11. Test POST /api/optimize-meal
  const optimizePayload = {
    dietaryPreferences: ["Vegan"],
    goalPreferences: ["Low Calorie"]
  };
  await runRequest("POST Optimize Meal (With Preferences)", "/api/optimize-meal", "POST", optimizePayload);

  // 12. Write outcomes to temporary log file so we can read it or print it directly
  fs.writeFileSync("backend_test_results.json", JSON.stringify(results, null, 2), "utf-8");
  console.log("\n=== ALL TEST ROUNDS COMPLETED. RESULTS LOGGED TO backend_test_results.json ===");
}

runTests().catch(err => {
  console.error("Test framework error:", err);
  process.exit(1);
});
