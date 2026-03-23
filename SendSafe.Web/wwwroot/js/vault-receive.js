window.SendSafeReceive = (function () {
    "use strict";

    const sessionId = window.sendSafeSessionId || "";

    const sessionIdText = document.getElementById("sessionIdText");
    const transferIdText = document.getElementById("transferIdText");
    const keyStatus = document.getElementById("keyStatus");
    const signalStatus = document.getElementById("signalStatus");
    const transferStatus = document.getElementById("transferStatus");
    const fileInfo = document.getElementById("fileInfo");
    const expiryCountdown = document.getElementById("expiryCountdown");
    const downloadUsageText = document.getElementById("downloadUsageText");
    const receiverEmailWrap = document.getElementById("receiverEmailWrap");
    const receiverEmailInput = document.getElementById("receiverEmailInput");
    const btnVerifyEmail = document.getElementById("btnVerifyEmail");
    const btnJoin = document.getElementById("btnJoin");
    const progressBar = document.getElementById("progressBar");

    const FRAME_TYPE_CHUNK = 1;
    const CHUNK_CHECKSUM_LENGTH = 32;

    let signalConnection = null;
    let peerConnection = null;
    let dataChannel = null;

    let senderConnectionId = null;
    let myReceiverConnectionId = null;

    let transferMeta = null;
    let decryptionKey = null;
    let verifiedReceiverEmail = null;

    let receivedChunks = [];
    let receivedChunkMap = new Map();
    let expectedChunks = 0;
    let receivedChunkCount = 0;
    let currentFileName = "";
    let currentFileType = "application/octet-stream";
    let expectedFileHash = "";
    let metaReceived = false;
    let completionSent = false;
    let transferCompleted = false;

    let countdownTimer = null;

    function setProgress(percent) {
        const value = Math.max(0, Math.min(100, percent || 0));
        progressBar.style.width = value + "%";
        progressBar.textContent = value + "%";
    }

    function safeJsonParse(text) {
        if (typeof text !== "string") return null;
        try {
            return JSON.parse(text);
        } catch {
            return null;
        }
    }

    function resetReceiveState() {
        receivedChunks = [];
        receivedChunkMap = new Map();
        expectedChunks = 0;
        receivedChunkCount = 0;
        currentFileName = "";
        currentFileType = "application/octet-stream";
        expectedFileHash = "";
        metaReceived = false;
        completionSent = false;
        transferCompleted = false;
        setProgress(0);
    }

    function closePeerResources() {
        if (dataChannel) {
            try { dataChannel.onopen = null; } catch { }
            try { dataChannel.onclose = null; } catch { }
            try { dataChannel.onerror = null; } catch { }
            try { dataChannel.onmessage = null; } catch { }
            try { dataChannel.close(); } catch { }
            dataChannel = null;
        }

        if (peerConnection) {
            try { peerConnection.close(); } catch { }
            peerConnection = null;
        }
    }

    function updateCountdown(expiresAtUtc) {
        if (countdownTimer) {
            clearInterval(countdownTimer);
            countdownTimer = null;
        }

        if (!expiresAtUtc) {
            expiryCountdown.textContent = "Unknown";
            return;
        }

        function tick() {
            if (transferCompleted) {
                expiryCountdown.textContent = "Completed";
                clearInterval(countdownTimer);
                countdownTimer = null;
                return;
            }

            const expiry = new Date(expiresAtUtc);
            const now = new Date();
            const diff = expiry.getTime() - now.getTime();

            if (diff <= 0) {
                expiryCountdown.textContent = "Expired";
                clearInterval(countdownTimer);
                countdownTimer = null;
                return;
            }

            const totalSeconds = Math.floor(diff / 1000);
            const minutes = Math.floor(totalSeconds / 60);
            const seconds = totalSeconds % 60;
            expiryCountdown.textContent = `${minutes}m ${seconds}s`;
        }

        tick();
        countdownTimer = setInterval(tick, 1000);
    }

    function getKeyFromUrl() {
        try {
            const url = new URL(window.location.href);
            return url.searchParams.get("key") || "";
        } catch {
            return "";
        }
    }

    async function readJsonResponse(response, fallbackMessage) {
        const rawText = await response.text();
        let result = null;

        if (rawText && rawText.trim()) {
            try {
                result = JSON.parse(rawText);
            } catch {
                throw new Error(rawText || fallbackMessage);
            }
        }

        if (!response.ok) {
            throw new Error(result?.message || rawText || fallbackMessage);
        }

        return result;
    }

    async function loadTransferMeta() {
        const response = await fetch(`/api/vault/session/${encodeURIComponent(sessionId)}`, {
            method: "GET",
            headers: {
                "Accept": "application/json"
            }
        });

        const result = await readJsonResponse(response, "Unable to load transfer details.");
        transferMeta = result?.data || result;

        if (!transferMeta) {
            throw new Error("Transfer details not found.");
        }

        transferIdText.textContent = transferMeta.transferId || "N/A";
        fileInfo.textContent = `${transferMeta.fileName || "Unknown"} | ${transferMeta.fileSize || 0} bytes`;
        downloadUsageText.textContent = `${transferMeta.downloadCount || 0} / ${transferMeta.maxDownloads || 0}`;
        updateCountdown(transferMeta.expiresAtUtc);

        if (transferMeta.allowedReceiverEmail) {
            receiverEmailWrap.style.display = "";
        }

        currentFileName = transferMeta.fileName || "download.bin";
        currentFileType = transferMeta.contentType || "application/octet-stream";
        expectedFileHash = transferMeta.fileHash || "";
    }

    async function verifyReceiverEmail() {
        const email = (receiverEmailInput.value || "").trim();

        if (!email) {
            window.SendSafeNotify.error("Enter your email.");
            return false;
        }

        const response = await fetch(`/api/vault/session/verify-receiver`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify({
                sessionId: sessionId,
                receiverEmail: email
            })
        });

        const result = await readJsonResponse(response, "Email verification failed.");

        if (!result?.isSuccessful && result?.isSuccessful !== undefined) {
            throw new Error(result?.message || "Email verification failed.");
        }

        verifiedReceiverEmail = email;
        window.SendSafeNotify.success("Email verified.");
        return true;
    }

    async function sha256Bytes(bytes) {
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return new Uint8Array(digest);
    }

    function uint8ArrayEquals(a, b) {
        if (!a || !b) return false;
        if (a.length !== b.length) return false;

        for (let i = 0; i < a.length; i++) {
            if (a[i] !== b[i]) return false;
        }

        return true;
    }

    function parseChunkFrame(buffer) {
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);

        let offset = 0;

        const frameType = view.getUint8(offset);
        offset += 1;

        if (frameType !== FRAME_TYPE_CHUNK) {
            throw new Error("Unknown binary frame type.");
        }

        const index = view.getUint32(offset, true);
        offset += 4;

        const ivLength = view.getUint16(offset, true);
        offset += 2;

        const checksumLength = view.getUint8(offset);
        offset += 1;

        const cipherLength = view.getUint32(offset, true);
        offset += 4;

        if (checksumLength !== CHUNK_CHECKSUM_LENGTH) {
            throw new Error("Invalid chunk checksum length.");
        }

        const expectedLength = 1 + 4 + 2 + 1 + 4 + ivLength + checksumLength + cipherLength;
        if (bytes.length !== expectedLength) {
            throw new Error("Chunk frame length mismatch.");
        }

        const ivBytes = bytes.slice(offset, offset + ivLength);
        offset += ivLength;

        const checksumBytes = bytes.slice(offset, offset + checksumLength);
        offset += checksumLength;

        const cipherBytes = bytes.slice(offset, offset + cipherLength);

        return {
            index,
            ivBytes,
            checksumBytes,
            cipherBytes
        };
    }

    function getReceivedIndices() {
        return Array.from(receivedChunkMap.keys()).sort(function (a, b) { return a - b; });
    }

    function sendResumeState() {
        if (!dataChannel || dataChannel.readyState !== "open") return;

        dataChannel.send(JSON.stringify({
            type: "resume-state",
            receivedIndices: getReceivedIndices()
        }));
    }

    async function finalizeFileIfReady() {
        if (!metaReceived) {
            throw new Error("File details were not received.");
        }

        if (!expectedChunks || receivedChunkCount < expectedChunks) {
            throw new Error("The file is incomplete.");
        }

        const orderedChunks = new Array(expectedChunks);
        for (let i = 0; i < expectedChunks; i++) {
            const chunkBytes = receivedChunkMap.get(i);
            if (!chunkBytes) {
                throw new Error("Some parts of the file are missing.");
            }
            orderedChunks[i] = chunkBytes;
        }

        const blob = new Blob(orderedChunks, { type: currentFileType });

        if (expectedFileHash) {
            const actualHash = await window.SendSafeCrypto.sha256OfBlob(blob);
            if (actualHash !== expectedFileHash) {
                throw new Error("File verification failed.");
            }
        }

        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = downloadUrl;
        a.download = currentFileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(downloadUrl);

        transferCompleted = true;
        setProgress(100);
        signalStatus.textContent = "File received securely.";
        transferStatus.textContent = "Download complete.";
        expiryCountdown.textContent = "Completed";

        const receiverAckTransferId = document.getElementById("receiverAckTransferId");
        const receiverCompleteModalEl = document.getElementById("receiverCompleteModal");

        if (receiverAckTransferId) {
            receiverAckTransferId.textContent = transferIdText.textContent || "N/A";
        }

        try {
            await fetch(`/api/vault/session/${encodeURIComponent(sessionId)}/consume`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({
                    checksum: expectedFileHash || null
                })
            });
        } catch (err) {
            console.error(err);
        }

        try {
            await loadTransferMeta();
        } catch (err) {
            console.error(err);
        }

        if (!completionSent && signalConnection && senderConnectionId && myReceiverConnectionId) {
            completionSent = true;
            try {
                await signalConnection.invoke(
                    "NotifyTransferCompleted",
                    senderConnectionId,
                    myReceiverConnectionId,
                    sessionId
                );
            } catch (err) {
                console.error(err);
            }
        }

        if (receiverCompleteModalEl && window.bootstrap) {
            const receiverCompleteModal = new bootstrap.Modal(receiverCompleteModalEl, {
                backdrop: "static",
                keyboard: false
            });
            receiverCompleteModal.show();
        }

        closePeerResources();

        try {
            if (signalConnection) {
                await signalConnection.stop();
            }
        } catch (err) {
            console.error(err);
        }

        btnJoin.disabled = true;
    }

    async function handleMetaMessage(payload) {
        expectedChunks = payload.totalChunks || 0;
        currentFileName = payload.fileName || currentFileName;
        currentFileType = payload.contentType || currentFileType;
        expectedFileHash = payload.fileHash || expectedFileHash;
        metaReceived = true;

        if (!receivedChunks.length || receivedChunks.length !== expectedChunks) {
            receivedChunks = new Array(expectedChunks);
        }

        transferStatus.textContent = "Receiving file...";
        setProgress(expectedChunks > 0 ? Math.round((receivedChunkCount / expectedChunks) * 100) : 0);
    }

    async function handleChunkBinary(buffer) {
        if (!decryptionKey) {
            throw new Error("The access key is missing.");
        }

        const frame = parseChunkFrame(buffer);

        if (receivedChunkMap.has(frame.index)) {
            return;
        }

        const ivBase64 = window.SendSafeCrypto.arrayBufferToBase64(frame.ivBytes.buffer);
        const cipherBase64 = window.SendSafeCrypto.arrayBufferToBase64(frame.cipherBytes.buffer);

        const plainBytes = await window.SendSafeCrypto.decryptChunk(
            decryptionKey,
            ivBase64,
            cipherBase64
        );

        const actualChecksum = await sha256Bytes(plainBytes);
        if (!uint8ArrayEquals(actualChecksum, frame.checksumBytes)) {
            throw new Error(`File verification failed on part ${frame.index}.`);
        }

        receivedChunks[frame.index] = plainBytes;
        receivedChunkMap.set(frame.index, plainBytes);
        receivedChunkCount = receivedChunkMap.size;

        const percent = expectedChunks > 0
            ? Math.round((receivedChunkCount / expectedChunks) * 100)
            : 0;

        setProgress(percent);
        transferStatus.textContent = `Receiving file... ${receivedChunkCount} of ${expectedChunks}`;
    }

    async function handleControlMessage(rawMessage) {
        const payload = safeJsonParse(rawMessage);
        if (!payload || !payload.type) return;

        if (payload.type === "meta") {
            await handleMetaMessage(payload);
            return;
        }

        if (payload.type === "complete") {
            await finalizeFileIfReady();
        }
    }

    async function joinSignalSession() {
        signalConnection = new signalR.HubConnectionBuilder()
            .withUrl("/hubs/signaling")
            .withAutomaticReconnect()
            .build();

        signalConnection.onreconnecting(function () {
            if (transferCompleted) return;
            signalStatus.textContent = "Reconnecting...";
        });

        signalConnection.onreconnected(function () {
            if (transferCompleted) return;
            signalStatus.textContent = "Connection restored.";
        });

        signalConnection.onclose(function () {
            if (transferCompleted) return;
            signalStatus.textContent = "Connection closed.";
        });

        signalConnection.on("PeerJoined", function (payload) {
            try {
                if (!payload || payload.sessionId !== sessionId) return;

                if (payload.role === "sender") {
                    senderConnectionId = payload.connectionId;
                    signalStatus.textContent = "Sender is ready.";
                }

                if (payload.role === "receiver") {
                    myReceiverConnectionId = payload.connectionId;
                }
            } catch (err) {
                console.error(err);
            }
        });

        signalConnection.on("ReceiveOffer", async function (offerJson, sourceConnectionId) {
            try {
                senderConnectionId = sourceConnectionId || senderConnectionId;

                if (!senderConnectionId) {
                    throw new Error("Sender is not available yet.");
                }

                closePeerResources();

                const offer = JSON.parse(offerJson);

                peerConnection = window.SendSafeRtc.createPeerConnection(sessionId, signalConnection, {
                    onConnectionStateChange: function (state) {
                        if (state === "connecting") {
                            signalStatus.textContent = "Connecting...";
                        } else if (state === "connected") {
                            signalStatus.textContent = "Connected.";
                        } else if (state === "disconnected") {
                            signalStatus.textContent = "Disconnected.";
                        } else if (state === "failed") {
                            signalStatus.textContent = "Connection failed.";
                        } else {
                            signalStatus.textContent = "Preparing...";
                        }
                    },
                    onIceConnectionStateChange: function (state) {
                        if (state === "checking") {
                            transferStatus.textContent = "Preparing secure download...";
                        } else if (state === "connected" || state === "completed") {
                            transferStatus.textContent = "Download is ready.";
                        } else if (state === "failed") {
                            transferStatus.textContent = "Connection failed.";
                        }
                    },
                    getTargetConnectionId: function () {
                        return senderConnectionId;
                    }
                });

                peerConnection.ondatachannel = function (event) {
                    dataChannel = event.channel;
                    dataChannel.binaryType = "arraybuffer";

                    dataChannel.onopen = function () {
                        transferStatus.textContent = "Secure download started.";
                        sendResumeState();
                    };

                    dataChannel.onclose = function () {
    if (transferCompleted) return;
    transferStatus.textContent = "Transfer closed.";
};

                    dataChannel.onerror = function () {
                        if (transferCompleted) return;
                        transferStatus.textContent = "Transfer error.";
                    };

                    dataChannel.onmessage = async function (messageEvent) {
                        try {
                            if (typeof messageEvent.data === "string") {
                                await handleControlMessage(messageEvent.data);
                                return;
                            }

                            if (messageEvent.data instanceof ArrayBuffer) {
                                await handleChunkBinary(messageEvent.data);
                                return;
                            }

                            if (messageEvent.data instanceof Blob) {
                                const buffer = await messageEvent.data.arrayBuffer();
                                await handleChunkBinary(buffer);
                            }
                        } catch (err) {
                            console.error(err);
                            if (transferCompleted) return;

                            transferStatus.textContent = err.message || "Download error.";
                            window.SendSafeNotify.error(err.message || "Download error.");

                            try {
                                if (signalConnection && senderConnectionId && myReceiverConnectionId) {
                                    await signalConnection.invoke(
                                        "NotifyTransferFailed",
                                        senderConnectionId,
                                        myReceiverConnectionId,
                                        sessionId,
                                        err.message || "Receiver processing error"
                                    );
                                }
                            } catch (hubErr) {
                                console.error(hubErr);
                            }
                        }
                    };
                };

                await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));

                const answer = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answer);

                await signalConnection.invoke("SendAnswer", senderConnectionId, JSON.stringify(peerConnection.localDescription));
                signalStatus.textContent = "Ready to receive.";
            } catch (err) {
                console.error(err);
                if (transferCompleted) return;
                signalStatus.textContent = err.message || "Could not continue.";
            }
        });

        signalConnection.on("ReceiveIceCandidate", async function (candidateJson, sourceConnectionId) {
            try {
                if (sourceConnectionId) {
                    senderConnectionId = sourceConnectionId;
                }

                if (!peerConnection) return;

                const candidate = JSON.parse(candidateJson);
                if (candidate) {
                    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
                }
            } catch (err) {
                console.error(err);
            }
        });

        signalConnection.on("TransferCompleted", function () {
            transferStatus.textContent = "Transfer complete.";
        });

        signalConnection.on("TransferFailed", function (payload) {
            if (transferCompleted) return;
            transferStatus.textContent = payload?.message || "Transfer failed.";
            window.SendSafeNotify.error(payload?.message || "Transfer failed.");
        });

        await signalConnection.start();
        await signalConnection.invoke("JoinSession", sessionId, "receiver");

        signalStatus.textContent = "Waiting for sender...";
    }

    async function onJoinClicked() {
        try {
            btnJoin.disabled = true;

            if (!sessionId) {
                throw new Error("Session ID is missing.");
            }

            if (transferMeta?.allowedReceiverEmail) {
                if (!verifiedReceiverEmail) {
                    throw new Error("Verify the authorized email first.");
                }
            }

            await joinSignalSession();
        } catch (err) {
            console.error(err);
            signalStatus.textContent = err.message || "Unable to receive the file.";
            window.SendSafeNotify.error(err.message || "Unable to receive the file.");
            btnJoin.disabled = false;
        }
    }

    async function init() {
        try {
            if (sessionIdText) {
                sessionIdText.textContent = sessionId || "N/A";
            }

            await loadTransferMeta();

            const keyFromUrl = getKeyFromUrl();
            if (!keyFromUrl) {
                keyStatus.textContent = "Missing access key.";
                btnJoin.disabled = true;
                throw new Error("Missing access key.");
            }

            decryptionKey = await window.SendSafeCrypto.importKeyFromBase64Url(keyFromUrl);
            keyStatus.textContent = "Access key ready.";

            btnJoin.addEventListener("click", onJoinClicked);

            if (btnVerifyEmail) {
                btnVerifyEmail.addEventListener("click", async function () {
                    try {
                        btnVerifyEmail.disabled = true;
                        await verifyReceiverEmail();
                    } catch (err) {
                        console.error(err);
                        window.SendSafeNotify.error(err.message || "Email verification failed.");
                    } finally {
                        btnVerifyEmail.disabled = false;
                    }
                });
            }
        } catch (err) {
            console.error(err);
            signalStatus.textContent = err.message || "Initialization failed.";
            window.SendSafeNotify.error(err.message || "Initialization failed.");
        }
    }

    resetReceiveState();
    init();

    return {
        init: init
    };
})();