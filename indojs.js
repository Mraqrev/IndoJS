#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

/**
 * Transpiles IndoJS code string to standard JavaScript.
 * Latency budget: 1-5ms
 */
function transpile(code) {
    let transpiled = code;
    const stringVault = [];

    // PHASE 1: THE LEXER & STRING VAULTING (CRITICAL)
    // Masking: extract strings into a temporary vault
    transpiled = transpiled.replace(/"([^"\\]*(\\.[^"\\]*)*)"/g, (match) => {
        const placeholder = `__STR_${stringVault.length}__`;
        stringVault.push(match);
        return placeholder;
    });

    // Terminator: replace single dots at the end of a word/line with a semicolon
    // We only replace dots followed by whitespace or EOF, ensuring decimals (e.g. 0.5) remain safe.
    transpiled = transpiled.replace(/(?<!\d)\.(?=\s|$)/g, ';');

    // Phase 4: Constraint for `tetap` re-assignment check
    const constVars = new Set([...transpiled.matchAll(/tetap\s+([a-zA-Z0-9_.]+)/g)].map(m => m[1]));
    transpiled = transpiled.replace(/ubah\s+([a-zA-Z0-9_.]+)\s+menjadi\s+(.+?);/g, (match, varName, newValue) => {
        if (constVars.has(varName)) {
            return `throw new Error("IndoJS Error: Variabel TETAP tidak bisa diubah nilainya.");`;
        }
        return `${varName} = ${newValue};`;
    });

    // Base Booleans & Types
    transpiled = transpiled.replace(/\bbenar\b/g, 'true');
    transpiled = transpiled.replace(/\bsalah\b/g, 'false');
    transpiled = transpiled.replace(/\bkosong\b/g, 'null');

    // Advanced Keywords & Object Support
    transpiled = transpiled.replace(/\bini\b/g, 'this');
    transpiled = transpiled.replace(/\bbaru\b/g, 'new');
    transpiled = transpiled.replace(/\btipe_dari\b/g, 'typeof');
    transpiled = transpiled.replace(/\bturunan_dari\b/g, 'instanceof');
    transpiled = transpiled.replace(/\blempar\b/g, 'throw');

    // Comparators & Logic Operators
    transpiled = transpiled.replace(/\blebih besar dari sama dengan\b/g, '>=');
    transpiled = transpiled.replace(/\blebih besar dari\b/g, '>');
    transpiled = transpiled.replace(/\blebih kecil dari sama dengan\b/g, '<=');
    transpiled = transpiled.replace(/\blebih kecil dari\b/g, '<');
    transpiled = transpiled.replace(/\bsama dengan\b/g, '===');
    transpiled = transpiled.replace(/\btidak sama dengan\b/g, '!==');

    // Handle `tak_ada` correctly
    transpiled = transpiled.replace(/jika\s+(.+?)\s+tak_ada\s+maka/g, 'jika $1 == null maka');
    transpiled = transpiled.replace(/\btak_ada\b/g, 'undefined');

    transpiled = transpiled.replace(/\bdan\b/g, '&&');
    transpiled = transpiled.replace(/\batau\b/g, '||');

    // 2. Variable & Constant Declarations
    transpiled = transpiled.replace(/buat\s+\{\s*(.+?)\s*\}\s+dari\s+(.+?);/g, 'let {$1} = $2;'); // Object Destructuring Let
    transpiled = transpiled.replace(/tetap\s+\{\s*(.+?)\s*\}\s+dari\s+(.+?);/g, 'const {$1} = $2;'); // Object Destructuring Const

    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+)\s+deretan\s+\[(.*?)\];/g, 'let $1 = [$2];');
    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+)\s*=\s*(.+?);/g, 'let $1 = $2;'); // new
    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+)\s*=\s*fungsi\s+panah\s*\((.*?)\)\s*\{/g, 'let $1 = ($2) => {');
    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+)\s+fungsi\s+panah\s*\((.*?)\)\s*\{/g, 'let $1 = ($2) => {'); // Assignment

    // Explicit value assignment
    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+)\s+(.+?)(?:[;.]\s*$|[;.](?=\s))/gm, 'let $1 = $2;');

    // Free strings that don't bind to variables
    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+|__STR_\d+__);/g, 'let $1;');
    transpiled = transpiled.replace(/tetap\s+([a-zA-Z0-9_.]+)\s+(.+?)(?:[;.]\s*$|[;.](?=\s))/gm, 'const $1 = $2;');
    transpiled = transpiled.replace(/ubah\s+([a-zA-Z0-9_.]+)\s+menjadi\s+(.+?)(?:[;.]\s*$|[;.](?=\s))/gm, '$1 = $2;');

    // 3. Destructuring & Spread Operators
    transpiled = transpiled.replace(/\bsebarkan\s+([a-zA-Z0-9_.]+)/g, '...$1');

    // 4. Operations
    transpiled = transpiled.replace(/tambah\s+([a-zA-Z0-9_.]+)\s+dengan\s+(.+?)(?:;|\.|$)/gm, '$1 += $2;');
    transpiled = transpiled.replace(/kurangi\s+([a-zA-Z0-9_.]+)\s+dengan\s+(.+?)(?:;|\.|$)/gm, '$1 -= $2;');
    transpiled = transpiled.replace(/kalikan\s+([a-zA-Z0-9_.]+)\s+dengan\s+(.+?)(?:;|\.|$)/gm, '$1 *= $2;');
    transpiled = transpiled.replace(/bagikan\s+([a-zA-Z0-9_.]+)\s+dengan\s+(.+?)(?:;|\.|$)/gm, '$1 /= $2;');

    // 4.5 Class & OOP
    transpiled = transpiled.replace(/\bkelas\s+([a-zA-Z0-9_]+)\s+turunan\s+([a-zA-Z0-9_]+)\s*\{/g, 'class $1 extends $2 {');
    transpiled = transpiled.replace(/\bkelas\s+([a-zA-Z0-9_]+)\s*\{/g, 'class $1 {');
    transpiled = transpiled.replace(/\bkonstruktor\s*\((.*?)\)\s*\{/g, 'constructor($1) {');
    transpiled = transpiled.replace(/\binduk\s*\((.*?)\)\s*\.\s*/g, 'super.');
    transpiled = transpiled.replace(/\binduk\s*\((.*?)\)\s*;/g, 'super($1);');
    transpiled = transpiled.replace(/\binduk\s*\((.*?)\)/g, 'super($1)');

    // 5. Control Flow
    transpiled = transpiled.replace(/jika tidak tapi\s+(.+?)\s+maka\s*\{/g, 'else if ($1) {');
    transpiled = transpiled.replace(/jika tidak\s+maka\s*\{/g, 'else {');
    transpiled = transpiled.replace(/jika\s+(.+?)\s+maka\s*\{/g, 'if ($1) {');

    // Support no-brace format: jika [x] maka [y];
    transpiled = transpiled.replace(/jika tidak tapi\s+(.+?)\s+maka\s+(.+?);/g, 'else if ($1) $2;');
    transpiled = transpiled.replace(/jika tidak\s+maka\s+(.+?);/g, 'else $1;');
    transpiled = transpiled.replace(/jika\s+(.+?)\s+maka\s+(.+?);/g, 'if ($1) $2;');

    let loopId = 0;
    transpiled = transpiled.replace(/ulang\s+(.+?)\s+kali\s+maka\s*\{/g, (match, n) => {
        let id = `_i${++loopId}`;
        return `for (let ${id} = 0; ${id} < ${n}; ${id}++) {`;
    });

    transpiled = transpiled.replace(/selama\s+(.+?)\s+maka\s*\{/g, 'while ($1) {');

    // Switch / Case
    transpiled = transpiled.replace(/\bpilih\s*\((.+?)\)\s*\{/g, 'switch ($1) {');
    transpiled = transpiled.replace(/\bkasus\s+(.+?):/g, 'case $1:');
    transpiled = transpiled.replace(/\bberhenti\s*;/g, 'break;');
    transpiled = transpiled.replace(/\blanjut\s*;/g, 'continue;');
    transpiled = transpiled.replace(/\bbawaan\s*:/g, 'default:');

    // 6. Functions & Scope
    transpiled = transpiled.replace(/asinkron\s+fungsi\s+([a-zA-Z0-9_.]+)\s*\((.*?)\)\s*\{/g, 'async function $1($2) {');
    transpiled = transpiled.replace(/asinkron\s+fungsi\s*\((.*?)\)\s*\{/g, 'async function($1) {');
    transpiled = transpiled.replace(/fungsi\s+([a-zA-Z0-9_.]+)\s*\((.*?)\)\s*\{/g, 'function $1($2) {');
    transpiled = transpiled.replace(/fungsi\s*\((.*?)\)\s*\{/g, 'function($1) {');

    // Arrow Functions support: fungsi panah (x) { ... } OR just passing through the (x) => { ... } format
    transpiled = transpiled.replace(/=\s*fungsi\s+panah\s*\((.*?)\)\s*\{/g, '= ($1) => {');
    transpiled = transpiled.replace(/fungsi\s+panah\s*\((.*?)\)\s*\{/g, '($1) => {');
    transpiled = transpiled.replace(/buat\s+([a-zA-Z0-9_.]+)\s+fungsi\s+panah\s*\((.*?)\)\s*\{/g, 'let $1 = ($2) => {'); // Assignment

    transpiled = transpiled.replace(/kembalikan\s+(.+?);/g, 'return $1;');
    transpiled = transpiled.replace(/kembalikan;/g, 'return;');
    transpiled = transpiled.replace(/\btunggu\b/g, 'await ');
    transpiled = transpiled.replace(/coba\s*\{/g, 'try {');
    transpiled = transpiled.replace(/\}\s*tangkap\s*\((.*?)\)\s*\{/g, '} catch ($1) {');
    transpiled = transpiled.replace(/\}\s*akhirnya\s*\{/g, '} finally {');

    // 7. Modul (Import/Export)
    transpiled = transpiled.replace(/\bekspor\s+tetap\s+([a-zA-Z0-9_.]+)\s+(.+?);/g, 'export const $1 = $2;');
    transpiled = transpiled.replace(/\bekspor\s+bawaan\s+([a-zA-Z0-9_.]+)\s*;/g, 'export default $1;');
    transpiled = transpiled.replace(/\bimpor\s+([a-zA-Z0-9_.]+)\s+dari\s+(['"].+?['"])\s*;/g, 'import $1 from $2;');
    transpiled = transpiled.replace(/\bimpor\s+\{\s*(.+?)\s*\}\s+dari\s+(['"].+?['"])\s*;/g, 'import { $1 } from $2;');

    // `tampilkan` helper if written as statement without parens
    transpiled = transpiled.replace(/tampilkan\s+(.+?);/g, 'tampilkan($1);');

    // Unmasking: restore strings from the vault
    transpiled = transpiled.replace(/__STR_(\d+)__/g, (match, index) => {
        return stringVault[parseInt(index, 10)];
    });

    return transpiled;
}


function injectIndoRuntime() {
    // Array methods
    if (!Array.prototype.dorong) {
        Object.defineProperty(Array.prototype, 'dorong', {
            value: function (...args) { return this.push(...args); },
            enumerable: false
        });
    }
    if (!Array.prototype.gabung) {
        Object.defineProperty(Array.prototype, 'gabung', {
            value: function (separator) { return this.join(separator); },
            enumerable: false
        });
    }
    if (!Object.getOwnPropertyDescriptor(Array.prototype, 'panjang')) {
        Object.defineProperty(Array.prototype, 'panjang', {
            get: function () { return this.length; },
            set: function (val) { this.length = val; },
            enumerable: false
        });
    }

    // String methods
    if (!String.prototype.ganti) {
        Object.defineProperty(String.prototype, 'ganti', {
            value: function (searchValue, replaceValue) { return this.replace(searchValue, replaceValue); },
            enumerable: false
        });
    }
    if (!String.prototype.hurufBesar) {
        Object.defineProperty(String.prototype, 'hurufBesar', {
            value: function () { return this.toUpperCase(); },
            enumerable: false
        });
    }
    if (!String.prototype.hurufKecil) {
        Object.defineProperty(String.prototype, 'hurufKecil', {
            value: function () { return this.toLowerCase(); },
            enumerable: false
        });
    }
    if (!String.prototype.pisah) {
        Object.defineProperty(String.prototype, 'pisah', {
            value: function (separator, limit) { return this.split(separator, limit); },
            enumerable: false
        });
    }

    return {
        tampilkan: (...args) => console.log(...args),
        Angka: {
            acak: Math.random,
            bulat: Math.round,
            akar: Math.sqrt,
            maks: Math.max,
            mutlak: Math.abs
        },
        Data: {
            urai: JSON.parse,
            jadikanTeks: JSON.stringify
        },
        Waktu: {
            sekarang: Date.now
        }
    };
}

async function main() {
    const args = process.argv.slice(2);

    if (args.length === 0) {
        console.error("Kesalahan: Harap masukkan file .indo.\nPenggunaan: node indojs.js <file.indo>");
        process.exit(1);
    }

    const inputFile = args[0];
    const filePath = path.resolve(process.cwd(), inputFile);

    if (!fs.existsSync(filePath)) {
        console.error(`Kesalahan: File tidak ditemukan -> ${filePath}`);
        process.exit(1);
    }

    if (path.extname(filePath) !== '.indo') {
        console.error(`Kesalahan: File harus berekstensi .indo`);
        process.exit(1);
    }

    // Read the file synchronously (lightweight and zero-dependency)
    const sourceCode = fs.readFileSync(filePath, 'utf-8');

    // Start high-resolution timer
    const startTime = process.hrtime.bigint();

    // Transpile the code
    const transpiledCode = transpile(sourceCode);

    // Inject runtime & prep arguments
    const runtime = injectIndoRuntime();
    const runtimeKeys = Object.keys(runtime);
    const runtimeValues = Object.values(runtime);

    // End timer
    const endTime = process.hrtime.bigint();
    const compileTimeMs = Number(endTime - startTime) / 1000000;

    // Execute 100% in-RAM using new AsyncFunction
    try {
        const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
        const executor = new AsyncFunction(...runtimeKeys, transpiledCode);
        await executor(...runtimeValues);
    } catch (error) {
        console.error("Kesalahan Eksekusi IndoJS:\n", error);
    }

    // Print Telemetry (as specified)
    console.log(`\n[IndoJS Execution | mraqrev Copyright] - Waktu Kompilasi: ${compileTimeMs.toFixed(3)} ms.`);
}

main().catch(err => console.error(err));
