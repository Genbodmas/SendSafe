window.SendSafeCrypto = (function () {
    "use strict";

    function arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        const chunkSize = 0x8000;

        for (let i = 0; i < bytes.length; i += chunkSize) {
            const sub = bytes.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, sub);
        }

        return btoa(binary);
    }

    function base64ToArrayBuffer(base64) {
        const binary = atob(base64);
        const len = binary.length;
        const bytes = new Uint8Array(len);

        for (let i = 0; i < len; i++) {
            bytes[i] = binary.charCodeAt(i);
        }

        return bytes.buffer;
    }

    function toBase64Url(base64) {
        return base64.replace(/\+/g, "_PLUS_").replace(/\//g, "_SLASH_").replace(/=+$/g, "").replace(/_PLUS_/g, "-").replace(/_SLASH_/g, "_");
    }

    function fromBase64Url(base64Url) {
        let base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
        while (base64.length % 4 !== 0) {
            base64 += "=";
        }
        return base64;
    }

    async function generateAesKey() {
        return await crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 },
            true,
            ["encrypt", "decrypt"]
        );
    }

    async function exportKeyToBase64Url(key) {
        const raw = await crypto.subtle.exportKey("raw", key);
        return toBase64Url(arrayBufferToBase64(raw));
    }

    async function importKeyFromBase64Url(base64Url) {
        const raw = base64ToArrayBuffer(fromBase64Url(base64Url));
        return await crypto.subtle.importKey(
            "raw",
            raw,
            { name: "AES-GCM" },
            false,
            ["encrypt", "decrypt"]
        );
    }

    function generateIv() {
        return crypto.getRandomValues(new Uint8Array(12));
    }

    async function encryptChunk(key, plainBytes) {
        const iv = generateIv();

        const cipherBuffer = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv },
            key,
            plainBytes
        );

        return {
            ivBase64: arrayBufferToBase64(iv.buffer),
            cipherBase64: arrayBufferToBase64(cipherBuffer)
        };
    }

    async function decryptChunk(key, ivBase64, cipherBase64) {
        const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
        const cipherBuffer = base64ToArrayBuffer(cipherBase64);

        const plainBuffer = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv },
            key,
            cipherBuffer
        );

        return new Uint8Array(plainBuffer);
    }

    async function sha256OfFile(file) {
        const arrayBuffer = await file.arrayBuffer();
        const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
        return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
    }

    async function sha256OfBlob(blob) {
        const arrayBuffer = await blob.arrayBuffer();
        const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
        return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
    }

    return {
        generateAesKey,
        exportKeyToBase64Url,
        importKeyFromBase64Url,
        encryptChunk,
        decryptChunk,
        sha256OfFile,
        sha256OfBlob,
        arrayBufferToBase64,
        base64ToArrayBuffer,
        toBase64Url,
        fromBase64Url
    };
})();