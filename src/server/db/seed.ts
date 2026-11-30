import type Database from "better-sqlite3";
import { deriveOrderStatus } from "./schema";
import type { TaskStatus } from "@/shared/types";

function addDays(base: Date, days: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
}

export function seedDatabase(db: Database.Database, now: Date = new Date()): void {
  const existing = db.prepare("SELECT COUNT(*) as c FROM workshops").get() as { c: number };
  if (existing.c > 0) return;

  const isoNow = now.toISOString();

  const insertWorkshop = db.prepare(
    `INSERT INTO workshops (id, name, city, trade, code_prefix, default_language, default_unit, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertTeam = db.prepare(
    `INSERT INTO teams (id, workshop_id, name, aliases) VALUES (?, ?, ?, ?)`,
  );
  const insertMember = db.prepare(
    `INSERT INTO members (id, workshop_id, team_id, name, aliases, role, language, voice_profile, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
  );
  const insertCustomer = db.prepare(
    `INSERT INTO customers (id, workshop_id, name, aliases, phone, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const insertOrder = db.prepare(
    `INSERT INTO orders (id, workshop_id, customer_id, code, trade, product, specs, measurements, materials, quantity, due_date, status, priority, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, order_id, stage, assignee_member_id, assignee_team_id, due_date, status, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertEvent = db.prepare(
    `INSERT INTO events (id, workshop_id, order_id, member_id, event_type, payload, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  const tx = db.transaction(() => {
    // 1. Sri Murugan Tailors (Chennai, Tamil)
    insertWorkshop.run("ws-tailoring", "Sri Murugan Tailors", "Chennai", "tailoring", "TL", "ta", "in", isoNow);
    insertMember.run("mem-murugan", "ws-tailoring", null, "Murugan", JSON.stringify(["Murugan", "முருகன்", "मुरुगन"]), "leader", "ta", isoNow);
    insertMember.run("mem-ramesh", "ws-tailoring", null, "Ramesh", JSON.stringify(["Ramesh", "Rameshu", "ரமேஷ்", "रमेश"]), "worker", "ta", isoNow);
    insertMember.run("mem-imran", "ws-tailoring", null, "Imran", JSON.stringify(["Imran", "இம்ரான்", "इमरान"]), "worker", "ta", isoNow);
    insertMember.run("mem-lakshmi", "ws-tailoring", null, "Lakshmi", JSON.stringify(["Lakshmi", "Laxmi", "லட்சுமி", "लक्ष्मी"]), "worker", "ta", isoNow);

    insertCustomer.run("cust-meera", "ws-tailoring", "Meera", JSON.stringify(["Meera", "Mira", "மீரா", "मीरा"]), "9840100001", isoNow);
    insertCustomer.run("cust-priya", "ws-tailoring", "Priya", JSON.stringify(["Priya", "ப்ரியா", "प्रिया"]), "9840100002", isoNow);
    insertCustomer.run("cust-stmarys", "ws-tailoring", "St. Mary's School", JSON.stringify(["St Marys", "St. Mary's", "School"]), "9840100003", isoNow);

    const tl1Tasks: TaskStatus[] = ["In Progress", "Pending"];
    insertOrder.run(
      "ord-tl-1", "ws-tailoring", "cust-meera", "TL-0001", "tailoring", "kurta",
      JSON.stringify({ neck: "round", sleeve: "three-quarter" }),
      JSON.stringify([{ name: "chest", value: 38, unit: "in" }, { name: "length", value: 42, unit: "in" }]),
      "cotton", 1, addDays(now, 2), deriveOrderStatus("New", tl1Tasks), "normal", "mem-murugan", isoNow, isoNow,
    );
    insertTask.run("tsk-tl-1a", "ord-tl-1", "cutting", "mem-ramesh", null, addDays(now, 1), "In Progress", "Check fabric grain", isoNow, isoNow);
    insertTask.run("tsk-tl-1b", "ord-tl-1", "stitching", "mem-imran", null, addDays(now, 2), "Pending", null, isoNow, isoNow);

    const tl2Tasks: TaskStatus[] = ["Completed", "In Progress"];
    insertOrder.run(
      "ord-tl-2", "ws-tailoring", "cust-priya", "TL-0002", "tailoring", "silk blouse",
      JSON.stringify({ lining: "cotton", hook: "back" }),
      JSON.stringify([{ name: "chest", value: 34, unit: "in" }, { name: "length", value: 14, unit: "in" }]),
      "kanchipuram silk", 1, addDays(now, 1), deriveOrderStatus("New", tl2Tasks), "high", "mem-murugan", isoNow, isoNow,
    );
    insertTask.run("tsk-tl-2a", "ord-tl-2", "cutting", "mem-ramesh", null, addDays(now, 0), "Completed", null, isoNow, isoNow);
    insertTask.run("tsk-tl-2b", "ord-tl-2", "stitching", "mem-lakshmi", null, addDays(now, 1), "In Progress", "Urgent wedding blouse", isoNow, isoNow);

    const tl3Tasks: TaskStatus[] = ["Pending", "Pending"];
    insertOrder.run(
      "ord-tl-3", "ws-tailoring", "cust-stmarys", "TL-0003", "tailoring", "school uniforms",
      JSON.stringify({ size: "mixed 8-12" }),
      JSON.stringify([]),
      "cotton twill", 20, addDays(now, 5), deriveOrderStatus("New", tl3Tasks), "normal", "mem-murugan", isoNow, isoNow,
    );
    insertTask.run("tsk-tl-3a", "ord-tl-3", "cutting", "mem-ramesh", null, addDays(now, 3), "Pending", null, isoNow, isoNow);
    insertTask.run("tsk-tl-3b", "ord-tl-3", "stitching", "mem-imran", null, addDays(now, 5), "Pending", null, isoNow, isoNow);

    // 2. Kumar Wood Works (Bengaluru, Kannada)
    insertWorkshop.run("ws-carpentry", "Kumar Wood Works", "Bengaluru", "carpentry", "CW", "kn", "ft", isoNow);
    insertMember.run("mem-venkatesh", "ws-carpentry", null, "Venkatesh", JSON.stringify(["Venkatesh", "Venky", "ವೆಂಕಟೇಶ್"]), "leader", "kn", isoNow);
    insertMember.run("mem-kumar", "ws-carpentry", null, "Kumar", JSON.stringify(["Kumar", "Kumaar", "ಕುಮಾರ್", "कुमार"]), "worker", "kn", isoNow);
    insertMember.run("mem-suresh", "ws-carpentry", null, "Suresh", JSON.stringify(["Suresh", "Suresha", "ಸುರೇಶ್", "सुरेश"]), "worker", "kn", isoNow);
    insertMember.run("mem-abdul", "ws-carpentry", null, "Abdul", JSON.stringify(["Abdul", "ಅಬ್ದುಲ್", "अब्दुल"]), "worker", "kn", isoNow);

    insertCustomer.run("cust-ravi", "ws-carpentry", "Ravi", JSON.stringify(["Ravi", "ರವಿ", "ரவி", "रवि"]), "9845000001", isoNow);
    insertCustomer.run("cust-anitha", "ws-carpentry", "Anitha", JSON.stringify(["Anitha", "Anita", "ಅನಿತಾ"]), "9845000002", isoNow);

    const cw1Tasks: TaskStatus[] = ["In Progress", "Pending"];
    insertOrder.run(
      "ord-cw-1", "ws-carpentry", "cust-ravi", "CW-0001", "carpentry", "dining table",
      JSON.stringify({ seats: "6-seater", finish: "natural matte" }),
      JSON.stringify([{ name: "length", value: 6, unit: "ft" }, { name: "width", value: 3, unit: "ft" }]),
      "teak wood", 1, addDays(now, 3), deriveOrderStatus("New", cw1Tasks), "normal", "mem-venkatesh", isoNow, isoNow,
    );
    insertTask.run("tsk-cw-1a", "ord-cw-1", "cutting", "mem-kumar", null, addDays(now, 1), "In Progress", null, isoNow, isoNow);
    insertTask.run("tsk-cw-1b", "ord-cw-1", "polishing", "mem-suresh", null, addDays(now, 3), "Pending", null, isoNow, isoNow);

    const cw2Tasks: TaskStatus[] = ["Completed", "In Progress"];
    insertOrder.run(
      "ord-cw-2", "ws-carpentry", "cust-anitha", "CW-0002", "carpentry", "wardrobe",
      JSON.stringify({ doors: "sliding" }),
      JSON.stringify([{ name: "height", value: 7, unit: "ft" }, { name: "width", value: 6, unit: "ft" }]),
      "plywood and laminate", 1, addDays(now, -1), deriveOrderStatus("New", cw2Tasks), "high", "mem-venkatesh", isoNow, isoNow,
    );
    insertTask.run("tsk-cw-2a", "ord-cw-2", "cutting", "mem-abdul", null, addDays(now, -2), "Completed", null, isoNow, isoNow);
    insertTask.run("tsk-cw-2b", "ord-cw-2", "assembly", "mem-kumar", null, addDays(now, -1), "In Progress", "Overdue — prioritize", isoNow, isoNow);

    // 3. Shakti Constructions (Hyderabad, Telugu)
    insertWorkshop.run("ws-masonry", "Shakti Constructions", "Hyderabad", "masonry", "SC", "te", "ft", isoNow);
    insertTeam.run("team-masons", "ws-masonry", "Masons team", JSON.stringify(["Masons team", "Masons", "Mesthri team", "మేస్త్రీ టీమ్"]));
    insertMember.run("mem-raju", "ws-masonry", null, "Raju", JSON.stringify(["Raju", "రాజు", "राजू"]), "leader", "te", isoNow);
    insertMember.run("mem-srinu", "ws-masonry", "team-masons", "Srinu", JSON.stringify(["Srinu", "Srinivas", "శ్రీను"]), "worker", "te", isoNow);
    insertMember.run("mem-babu", "ws-masonry", "team-masons", "Babu", JSON.stringify(["Babu", "బాబు"]), "worker", "te", isoNow);
    insertMember.run("mem-mahesh", "ws-masonry", null, "Mahesh", JSON.stringify(["Mahesh", "మహేష్"]), "worker", "te", isoNow);

    insertCustomer.run("cust-reddy", "ws-masonry", "Reddy", JSON.stringify(["Reddy", "రెడ్డి"]), "9848000001", isoNow);
    insertCustomer.run("cust-sharma", "ws-masonry", "Sharma", JSON.stringify(["Sharma", "శర్మ", "शर्मा"]), "9848000002", isoNow);

    const sc1Tasks: TaskStatus[] = ["In Progress", "Pending"];
    insertOrder.run(
      "ord-sc-1", "ws-masonry", "cust-reddy", "SC-0001", "masonry", "compound wall",
      JSON.stringify({ thickness: "9 inch" }),
      JSON.stringify([{ name: "length", value: 40, unit: "ft" }, { name: "height", value: 6, unit: "ft" }]),
      "red brick and cement", 1, addDays(now, 4), deriveOrderStatus("New", sc1Tasks), "normal", "mem-raju", isoNow, isoNow,
    );
    insertTask.run("tsk-sc-1a", "ord-sc-1", "brickwork", null, "team-masons", addDays(now, 2), "In Progress", null, isoNow, isoNow);
    insertTask.run("tsk-sc-1b", "ord-sc-1", "plastering", null, "team-masons", addDays(now, 4), "Pending", null, isoNow, isoNow);

    const sc2Tasks: TaskStatus[] = ["Pending"];
    insertOrder.run(
      "ord-sc-2", "ws-masonry", "cust-sharma", "SC-0002", "masonry", "bathroom tiling",
      JSON.stringify({ finish: "anti-skid" }),
      JSON.stringify([{ name: "width", value: 8, unit: "ft" }, { name: "length", value: 10, unit: "ft" }]),
      "ceramic tiles", 1, addDays(now, 1), deriveOrderStatus("New", sc2Tasks), "high", "mem-raju", isoNow, isoNow,
    );
    insertTask.run("tsk-sc-2a", "ord-sc-2", "tiling", "mem-srinu", null, addDays(now, 1), "Pending", null, isoNow, isoNow);

    // 4. Rangoli Painters (Delhi, Hindi)
    insertWorkshop.run("ws-painting", "Rangoli Painters", "Delhi", "painting", "RP", "hi", "ft", isoNow);
    insertTeam.run("team-meena", "ws-painting", "Meena's team", JSON.stringify(["Meena's team", "Meena team", "मीना की टीम", "Meena"]));
    insertMember.run("mem-sunil", "ws-painting", null, "Sunil", JSON.stringify(["Sunil", "सुनील"]), "leader", "hi", isoNow);
    insertMember.run("mem-meena", "ws-painting", "team-meena", "Meena", JSON.stringify(["Meena", "Mina", "मीना"]), "worker", "hi", isoNow);
    insertMember.run("mem-pooja", "ws-painting", "team-meena", "Pooja", JSON.stringify(["Pooja", "Puja", "पूजा"]), "worker", "hi", isoNow);
    insertMember.run("mem-arjun", "ws-painting", "team-meena", "Arjun", JSON.stringify(["Arjun", "अर्जुन"]), "worker", "hi", isoNow);
    insertMember.run("mem-vikram", "ws-painting", null, "Vikram", JSON.stringify(["Vikram", "विक्रम"]), "worker", "hi", isoNow);

    insertCustomer.run("cust-verma", "ws-painting", "Verma", JSON.stringify(["Verma", "वर्मा"]), "9811000001", isoNow);
    insertCustomer.run("cust-kapoor", "ws-painting", "Kapoor", JSON.stringify(["Kapoor", "कपूर"]), "9811000002", isoNow);

    const rp1Tasks: TaskStatus[] = ["Completed", "Pending"];
    insertOrder.run(
      "ord-rp-1", "ws-painting", "cust-verma", "RP-0001", "painting", "first-floor painting",
      JSON.stringify({ coats: "2", shade: "ivory white" }),
      JSON.stringify([{ name: "length", value: 40, unit: "ft" }, { name: "width", value: 30, unit: "ft" }]),
      "matte emulsion", 1, addDays(now, 2), deriveOrderStatus("New", rp1Tasks), "normal", "mem-sunil", isoNow, isoNow,
    );
    insertTask.run("tsk-rp-1a", "ord-rp-1", "primer", "mem-vikram", null, addDays(now, 0), "Completed", null, isoNow, isoNow);
    insertTask.run("tsk-rp-1b", "ord-rp-1", "painting", null, "team-meena", addDays(now, 2), "Pending", null, isoNow, isoNow);

    const rp2Tasks: TaskStatus[] = ["In Progress"];
    insertOrder.run(
      "ord-rp-2", "ws-painting", "cust-kapoor", "RP-0002", "painting", "texture wall",
      JSON.stringify({ pattern: "sandstone" }),
      JSON.stringify([{ name: "width", value: 12, unit: "ft" }, { name: "height", value: 10, unit: "ft" }]),
      "royal texture", 1, addDays(now, 3), deriveOrderStatus("New", rp2Tasks), "normal", "mem-sunil", isoNow, isoNow,
    );
    insertTask.run("tsk-rp-2a", "ord-rp-2", "texture", "mem-vikram", null, addDays(now, 3), "In Progress", null, isoNow, isoNow);

    // 5. Utsav Decorators (Kochi, Malayalam)
    insertWorkshop.run("ws-decoration", "Utsav Decorators", "Kochi", "decoration", "UD", "ml", "ft", isoNow);
    insertMember.run("mem-thomas", "ws-decoration", null, "Thomas", JSON.stringify(["Thomas", "തോമസ്"]), "leader", "ml", isoNow);
    insertMember.run("mem-anjali", "ws-decoration", null, "Anjali", JSON.stringify(["Anjali", "അഞ്ജലി"]), "worker", "ml", isoNow);
    insertMember.run("mem-biju", "ws-decoration", null, "Biju", JSON.stringify(["Biju", "ബിജു"]), "worker", "ml", isoNow);
    insertMember.run("mem-faisal", "ws-decoration", null, "Faisal", JSON.stringify(["Faisal", "ഫൈസൽ"]), "worker", "ml", isoNow);

    insertCustomer.run("cust-nair", "ws-decoration", "Nair", JSON.stringify(["Nair", "നായർ"]), "9847000001", isoNow);
    insertCustomer.run("cust-menon", "ws-decoration", "Menon", JSON.stringify(["Menon", "മേനോൻ"]), "9847000002", isoNow);

    const ud1Tasks: TaskStatus[] = ["Completed", "In Progress", "Pending"];
    insertOrder.run(
      "ord-ud-1", "ws-decoration", "cust-nair", "UD-0001", "decoration", "wedding stage",
      JSON.stringify({ theme: "traditional kerala" }),
      JSON.stringify([{ name: "width", value: 24, unit: "ft" }, { name: "depth", value: 12, unit: "ft" }]),
      "fresh jasmine and drape", 1, addDays(now, 2), deriveOrderStatus("New", ud1Tasks), "high", "mem-thomas", isoNow, isoNow,
    );
    insertTask.run("tsk-ud-1a", "ord-ud-1", "framing", "mem-biju", null, addDays(now, 0), "Completed", null, isoNow, isoNow);
    insertTask.run("tsk-ud-1b", "ord-ud-1", "floral", "mem-anjali", null, addDays(now, 1), "In Progress", null, isoNow, isoNow);
    insertTask.run("tsk-ud-1c", "ord-ud-1", "lighting", "mem-faisal", null, addDays(now, 2), "Pending", null, isoNow, isoNow);

    const ud2Tasks: TaskStatus[] = ["Pending"];
    insertOrder.run(
      "ord-ud-2", "ws-decoration", "cust-menon", "UD-0002", "decoration", "Onam floral décor",
      JSON.stringify({ style: "pookkalam" }),
      JSON.stringify([{ name: "diameter", value: 15, unit: "ft" }]),
      "marigold and jasmine", 1, addDays(now, 4), deriveOrderStatus("New", ud2Tasks), "normal", "mem-thomas", isoNow, isoNow,
    );
    insertTask.run("tsk-ud-2a", "ord-ud-2", "floral", "mem-anjali", null, addDays(now, 4), "Pending", null, isoNow, isoNow);

    insertEvent.run("evt-seed", "ws-tailoring", "ord-tl-1", "mem-murugan", "seed_initialized", JSON.stringify({ workshops: 5 }), isoNow);
  });

  tx();
}

export function resetDatabase(db: Database.Database, now: Date = new Date()): void {
  const tx = db.transaction(() => {
    db.exec(`
      DELETE FROM events;
      DELETE FROM pending_actions;
      DELETE FROM messages;
      DELETE FROM tasks;
      DELETE FROM orders;
      DELETE FROM customers;
      DELETE FROM members;
      DELETE FROM teams;
      DELETE FROM workshops;
    `);
  });
  tx();
  seedDatabase(db, now);
}
