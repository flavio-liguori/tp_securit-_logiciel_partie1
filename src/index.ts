import { AndroidManifestParser } from "./lib/AndroidManifest.js";

import fs from "fs";
import path from "path";

const args = process.argv.slice(2);

if (args.length === 0) {
	console.error("Please provide the path to the Android application as an argument.");
	process.exit(1);
}

const androidAppPath = args[0];

if (!androidAppPath || !fs.existsSync(androidAppPath) || !fs.lstatSync(androidAppPath).isDirectory()) {
	console.error(`The provided path "${androidAppPath}" is not a valid directory.`);
	process.exit(1);
}

const manifestPath = path.join(androidAppPath, "app/src/main/AndroidManifest.xml");

if (!fs.existsSync(manifestPath)) {
	console.error(`Could not find AndroidManifest.xml at "${manifestPath}".`);
	process.exit(1);
}

const manifestParser = new AndroidManifestParser();
const manifest = manifestParser.parse(manifestPath);

console.log("Activities :");
for (const activity of manifest.manifest.application.activity ?? []) {
	console.log("\t-", activity["@android:name"]);
}

// Step 4: Copy Security.kt
const securitySourcePath = path.join(process.cwd(), "ressources/Security.kt");
if (!fs.existsSync(securitySourcePath)) {
	console.error(`Could not find Security.kt at "${securitySourcePath}".`);
	process.exit(1);
}

const securityContent = fs.readFileSync(securitySourcePath, "utf-8");
const packageMatch = securityContent.match(/package\s+([\w.]+)/);

if (!packageMatch) {
	console.error("Could not find package name in Security.kt.");
	process.exit(1);
}

const packageName = packageMatch[1];
if (!packageName) {
	console.error("Could not parse package name.");
	process.exit(1);
}
const packagePath = packageName.replace(/\./g, "/");
const securityDestDir = path.join(androidAppPath, "app/src/main/java", packagePath);
const securityDestPath = path.join(securityDestDir, "Security.kt");

if (!fs.existsSync(securityDestDir)) {
	fs.mkdirSync(securityDestDir, { recursive: true });
}

fs.writeFileSync(securityDestPath, securityContent);
// Step 5: Copy Security.kt (previous step logic remains, just context)
// ... (Logic for copying Security.kt is already there, I will append Step 6 below it)

// Step 6: Locate Main Activity Class
console.log("Locating Main Activity...");

type IntentFilter = {
	action?: { "@android:name": string } | { "@android:name": string }[];
	category?: { "@android:name": string } | { "@android:name": string }[];
};

type Activity = {
	"@android:name": string;
	"intent-filter"?: IntentFilter | IntentFilter[];
};

let mainActivityName: string | null = null;

const activities = manifest.manifest.application.activity ?? [];
const activityList: Activity[] = Array.isArray(activities) ? activities : [activities];

for (const activity of activityList) {
	if (!activity["intent-filter"]) continue;

	const filters = Array.isArray(activity["intent-filter"]) ? activity["intent-filter"] : [activity["intent-filter"]];

	for (const filter of filters) {
		const actions = filter.action ? (Array.isArray(filter.action) ? filter.action : [filter.action]) : [];
		const categories = filter.category ? (Array.isArray(filter.category) ? filter.category : [filter.category]) : [];

		const hasMain = actions.some(a => a["@android:name"] === "android.intent.action.MAIN");
		const hasLauncher = categories.some(c => c["@android:name"] === "android.intent.category.LAUNCHER");

		if (hasMain && hasLauncher) {
			mainActivityName = activity["@android:name"];
			break;
		}
	}
	if (mainActivityName) break;
}

if (!mainActivityName) {
	console.error("Could not find Main Activity in AndroidManifest.xml");
	process.exit(1);
}

console.log(`Main Activity found: ${mainActivityName}`);

// Handle relative activity names (start with .)
if (mainActivityName.startsWith(".")) {
	// If we had package name from manifest, we could prepend it.
	// For now, let's just strip the dot to get the simple class name search.
	// Actually, if it is ".MainActivity", the class is likely "class MainActivity".
}

// Extract simple class name (e.g. from "com.example.MainActivity" or ".MainActivity" -> "MainActivity")
const simpleClassName = mainActivityName.split(".").pop();

if (!simpleClassName) {
	console.error(`Invalid activity name: ${mainActivityName}`);
	process.exit(1);
}

function findFileDefiningClass(dir: string, className: string): string | null {
	if (!fs.existsSync(dir)) return null;
	const files = fs.readdirSync(dir);

	for (const file of files) {
		const fullPath = path.join(dir, file);
		const stat = fs.lstatSync(fullPath);

		if (stat.isDirectory()) {
			const found = findFileDefiningClass(fullPath, className);
			if (found) return found;
		} else if (file.endsWith(".kt") || file.endsWith(".java")) {
			const content = fs.readFileSync(fullPath, "utf-8");
			// Look for "class MainActivity" or "class MainActivity :" or similar.
			// Be careful about comments, but simple regex should suffice for this task.
			const regex = new RegExp(`class\\s+${className}\\b`);
			if (regex.test(content)) {
				return fullPath;
			}
		}
	}
	return null;
}

const srcDir = path.join(androidAppPath, "app/src/main/java");
const mainActivityFile = findFileDefiningClass(srcDir, simpleClassName);

if (!mainActivityFile) {
	console.error(`Could not find file defining class ${simpleClassName} in ${srcDir}`);
	process.exit(1);
}

console.log(`Main Activity defined in: ${mainActivityFile}`);

// Step 7: Inject Security Check
console.log("Injecting security check...");

let activityContent = fs.readFileSync(mainActivityFile, "utf-8");

// Regex to find onCreate method signature in Kotlin
// Matches: fun onCreate(savedInstanceState: Bundle?) {
// Or: override fun onCreate(savedInstanceState: Bundle?) {
const onCreateRegex = /(fun\s+onCreate\s*\(\s*\w+\s*:\s*Bundle\??\s*\)\s*\{)/;

if (!onCreateRegex.test(activityContent)) {
	console.error("Could not find onCreate method in Main Activity.");
	process.exit(1);
}

// Inject the call at the start of the method
const injectionCode = `\n        com.example.mascot.SecurityProtector.verifyEnvironment(this)`;
const newContent = activityContent.replace(onCreateRegex, `$1${injectionCode}`);

fs.writeFileSync(mainActivityFile, newContent);
console.log("Successfully injected security check into MainActivity.");
