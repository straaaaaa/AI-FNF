const fs = require('fs');
const path = require('path');

const manifest = {
  songs: [],
  characters: []
};

function scanBaseFolder(targetDir, labelName) {
  if (!fs.existsSync(targetDir)) return;

  // 1. 楽曲スキャン（dataフォルダ内の全曲と難易度を自動検出）
  const dataDir = path.join(targetDir, 'data');
  if (fs.existsSync(dataDir)) {
    fs.readdirSync(dataDir).forEach(entry => {
      const songPath = path.join(dataDir, entry);
      if (fs.statSync(songPath).isDirectory()) {
        const files = fs.readdirSync(songPath);
        const jsonFiles = files.filter(
          f => f.endsWith('.json') && !f.includes('dialogue') && !f.includes('events')
        );

        if (jsonFiles.length > 0) {
          const difficulties = [];
          jsonFiles.forEach(jf => {
            const base = jf.replace('.json', '');
            if (base === entry) {
              difficulties.push('normal');
            } else if (base.startsWith(entry + '-')) {
              difficulties.push(base.replace(entry + '-', ''));
            }
          });

          manifest.songs.push({
            name: entry,
            folder: entry,
            source: targetDir.replace(/\\/g, '/'),
            modName: labelName,
            difficulties: difficulties.length > 0 ? difficulties : ['normal']
          });
        }
      }
    });
  }

  // 2. キャラクタースキャン（charactersフォルダ内の全JSONを検出）
  const charDir = path.join(targetDir, 'characters');
  if (fs.existsSync(charDir)) {
    fs.readdirSync(charDir).forEach(file => {
      if (file.endsWith('.json')) {
        const id = file.replace('.json', '');
        if (!id.endsWith('-dead')) {
          manifest.characters.push({
            name: `${id} (${labelName})`,
            id: id,
            source: targetDir.replace(/\\/g, '/')
          });
        }
      }
    });
  }
}

// 1. Psych Engine 0.6.3 本体（assets/psychAssets/assets）をスキャン
scanBaseFolder('assets/psychAssets/assets', 'Psych 0.6.3');

// 2. assets/mods 内の全Mod（Psych 0.4.1〜1.0.4 & Kade全バージョン）をスキャン
const modsRoot = 'assets/mods';
if (fs.existsSync(modsRoot)) {
  fs.readdirSync(modsRoot).forEach(modFolder => {
    const fullModPath = path.join(modsRoot, modFolder);
    if (fs.statSync(fullModPath).isDirectory()) {
      scanBaseFolder(fullModPath, modFolder);
      scanBaseFolder(path.join(fullModPath, 'assets'), modFolder);
    }
  });
}

fs.writeFileSync('manifest.json', JSON.stringify(manifest, null, 2));
console.log(`スキャン完了: ${manifest.songs.length}曲 / ${manifest.characters.length}キャラクターを検出しました。`);