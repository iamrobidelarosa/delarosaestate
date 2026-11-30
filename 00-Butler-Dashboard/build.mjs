import { copyFile, cp, mkdir } from "node:fs/promises";

const publishDirectory = new URL("../dist/", import.meta.url);
const invitation = new URL("../jewel-mae-eighteen.html", import.meta.url);
const photoAssets = new URL("../jewel-mae-assets/", import.meta.url);

await mkdir(publishDirectory, { recursive: true });
await copyFile(invitation, new URL("index.html", publishDirectory));
await copyFile(invitation, new URL("jewel-mae-eighteen.html", publishDirectory));
await cp(photoAssets, new URL("jewel-mae-assets/", publishDirectory), { recursive: true });
