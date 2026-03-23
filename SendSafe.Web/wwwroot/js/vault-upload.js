window.SendSafeUpload = (function () {
    "use strict";

    const fileInput = document.getElementById("fileInput");
    const expiryMinutes = document.getElementById("expiryMinutes");
    const maxDownloads = document.getElementById("maxDownloads");
    const allowedReceiverEmail = document.getElementById("allowedReceiverEmail");

    const btnCreateLink = document.getElementById("btnCreateLink");
    const btnResetSession = document.getElementById("btnResetSession");
    const btnCopyLink = document.getElementById("btnCopyLink");
    const btnGenerateQr = document.getElementById("btnGenerateQr");
    const btnExportQr = document.getElementById("btnExportQr");
    const btnCreateOwnAfterSend = document.getElementById("btnCreateOwnAfterSend");

    const resultSection = document.getElementById("resultSection");
    const sessionIdText = document.getElementById("sessionIdText");
    const transferIdText = document.getElementById("transferIdText");
    const expiryCountdown = document.getElementById("expiryCountdown");
    const downloadUsageText = document.getElementById("downloadUsageText");
    const secureLinkText = document.getElementById("secureLinkText");

    const qrWrap = document.getElementById("qrWrap");
    const qrImage = document.getElementById("qrImage");
    const qrEmptyState = document.getElementById("qrEmptyState");

    const signalStatus = document.getElementById("signalStatus");
    const transferStatus = document.getElementById("transferStatus");
    const progressBar = document.getElementById("progressBar");

    const FRAME_TYPE_CHUNK = 1;
    const CHUNK_SIZE = 64 * 1024;
    const RESUME_WAIT_MS = 700;

    let signalConnection = null;
    let peerConnection = null;
    let dataChannel = null;

    let mySenderConnectionId = null;
    let activeReceiverConnectionId = null;
    let sessionId = null;
    let transferId = null;
    let secureLink = null;
    let aesKey = null;
    let selectedFile = null;
    let transferMeta = null;

    let transferCompleted = false;
    let countdownTimer = null;

    let fileHash = "";
    let preparedMeta = null;
    let preparedChunkFrames = [];
    let preparedChunkCount = 0;
    let sendStarted = false;
    let resumeTimer = null;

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

    function clearResumeTimer() {
        if (resumeTimer) {
            clearTimeout(resumeTimer);
            resumeTimer = null;
        }
    }

    function closePeerResources() {
        clearResumeTimer();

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

        sendStarted = false;
    }

    function resetPreparedChunks() {
        preparedMeta = null;
        preparedChunkFrames = [];
        preparedChunkCount = 0;
        fileHash = "";
        sendStarted = false;
        clearResumeTimer();
    }

    function resetUiForNewSession() {
        if (countdownTimer) {
            clearInterval(countdownTimer);
            countdownTimer = null;
        }

        closePeerResources();

        sessionId = null;
        transferId = null;
        secureLink = null;
        aesKey = null;
        selectedFile = null;
        transferMeta = null;
        activeReceiverConnectionId = null;
        mySenderConnectionId = null;

        resetPreparedChunks();

        if (signalConnection) {
            signalConnection.stop().catch(() => { });
            signalConnection = null;
        }

        resultSection.style.display = "none";

        if (qrWrap) {
            qrWrap.style.display = "none";
        }

        if (qrImage) {
            qrImage.removeAttribute("src");
            qrImage.onload = null;
            qrImage.onerror = null;
        }

        if (qrEmptyState) {
            qrEmptyState.style.display = "";
            qrEmptyState.textContent = "QR code will appear here after you click Show QR.";
        }

        sessionIdText.textContent = "";
        transferIdText.textContent = "";
        expiryCountdown.textContent = "Waiting...";
        downloadUsageText.textContent = "0 / 0";
        secureLinkText.value = "";

        signalStatus.textContent = "Waiting to start...";
        transferStatus.textContent = "Idle";

        transferCompleted = false;
        setProgress(0);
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

    async function sha256Bytes(bytes) {
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return new Uint8Array(digest);
    }

    function buildChunkFrame(index, ivBytes, cipherBytes, checksumBytes) {
        const ivLength = ivBytes.length;
        const checksumLength = checksumBytes.length;
        const cipherLength = cipherBytes.length;

        const totalLength = 1 + 4 + 2 + 1 + 4 + ivLength + checksumLength + cipherLength;
        const buffer = new ArrayBuffer(totalLength);
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);

        let offset = 0;

        view.setUint8(offset, FRAME_TYPE_CHUNK);
        offset += 1;

        view.setUint32(offset, index, true);
        offset += 4;

        view.setUint16(offset, ivLength, true);
        offset += 2;

        view.setUint8(offset, checksumLength);
        offset += 1;

        view.setUint32(offset, cipherLength, true);
        offset += 4;

        bytes.set(ivBytes, offset);
        offset += ivLength;

        bytes.set(checksumBytes, offset);
        offset += checksumLength;

        bytes.set(cipherBytes, offset);

        return buffer;
    }

    async function prepareChunkFrames() {
        if (!selectedFile) {
            throw new Error("Select a file first.");
        }

        if (preparedChunkFrames.length > 0 && preparedMeta) {
            return;
        }

        transferStatus.textContent = "Preparing your file...";
        setProgress(0);

        fileHash = await window.SendSafeCrypto.sha256OfFile(selectedFile);
        const totalChunks = Math.ceil(selectedFile.size / CHUNK_SIZE);

        preparedChunkFrames = new Array(totalChunks);

        for (let index = 0; index < totalChunks; index++) {
            const start = index * CHUNK_SIZE;
            const end = Math.min(start + CHUNK_SIZE, selectedFile.size);
            const blobPart = selectedFile.slice(start, end);
            const plainBuffer = await blobPart.arrayBuffer();
            const plainBytes = new Uint8Array(plainBuffer);

            const encrypted = await window.SendSafeCrypto.encryptChunk(aesKey, plainBytes);
            const ivBytes = new Uint8Array(window.SendSafeCrypto.base64ToArrayBuffer(encrypted.ivBase64));
            const cipherBytes = new Uint8Array(window.SendSafeCrypto.base64ToArrayBuffer(encrypted.cipherBase64));
            const checksumBytes = await sha256Bytes(plainBytes);

            preparedChunkFrames[index] = buildChunkFrame(index, ivBytes, cipherBytes, checksumBytes);

            const percent = Math.round(((index + 1) / totalChunks) * 100);
            setProgress(percent);
        }

        preparedChunkCount = totalChunks;
        preparedMeta = {
            type: "meta",
            fileName: selectedFile.name,
            contentType: selectedFile.type || "application/octet-stream",
            fileSize: selectedFile.size,
            totalChunks: totalChunks,
            fileHash: fileHash,
            transport: "binary-chunk-v1",
            checksumPerChunk: true
        };

        transferStatus.textContent = "File is ready to send.";
        setProgress(0);
    }

    async function createTransfer() {
        selectedFile = fileInput.files && fileInput.files.length ? fileInput.files[0] : null;

        if (!selectedFile) {
            throw new Error("Select a file first.");
        }

        aesKey = await window.SendSafeCrypto.generateAesKey();
        const keyBase64Url = await window.SendSafeCrypto.exportKeyToBase64Url(aesKey);

        await prepareChunkFrames();

        const response = await fetch("/api/vault/session", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify({
                fileName: selectedFile.name,
                fileSize: selectedFile.size,
                contentType: selectedFile.type || "application/octet-stream",
                expiryMinutes: parseInt(expiryMinutes.value || "15", 10),
                maxDownloads: parseInt(maxDownloads.value || "1", 10),
                allowedReceiverEmail: (allowedReceiverEmail.value || "").trim() || null,
                fileHash: fileHash
            })
        });

        const result = await readJsonResponse(response, "Failed to create secure transfer.");
        const data = result?.data || result;

        if (!data) {
            throw new Error(result?.message || "Failed to create secure transfer.");
        }

        sessionId = data.sessionId;
        transferId = data.transferId;
        transferMeta = data;

        secureLink = `${window.location.origin}/Vault/Receive/${encodeURIComponent(sessionId)}?key=${encodeURIComponent(keyBase64Url)}`;

        sessionIdText.textContent = sessionId || "";
        transferIdText.textContent = transferId || "";
        secureLinkText.value = secureLink || "";
        downloadUsageText.textContent = `${data.downloadCount || 0} / ${data.maxDownloads || 0}`;
        updateCountdown(data.expiresAtUtc);

        resultSection.style.display = "";
    }

    async function refreshTransferMeta() {
        if (!sessionId) return null;

        const response = await fetch(`/api/vault/session/${encodeURIComponent(sessionId)}`, {
            method: "GET",
            headers: {
                "Accept": "application/json"
            }
        });

        const result = await readJsonResponse(response, "Unable to load transfer metadata.");
        const data = result?.data || result;

        if (data) {
            transferMeta = data;
            downloadUsageText.textContent = `${data.downloadCount || 0} / ${data.maxDownloads || 0}`;
            updateCountdown(data.expiresAtUtc);
        }

        return data;
    }

    async function beginChunkSendFromReceivedIndices(receivedIndices) {
        if (!dataChannel || dataChannel.readyState !== "open") {
            throw new Error("Transfer channel is not open.");
        }

        if (!preparedMeta || preparedChunkFrames.length === 0) {
            throw new Error("File is not ready to send.");
        }

        if (sendStarted) {
            return;
        }

        sendStarted = true;
        clearResumeTimer();

        dataChannel.send(JSON.stringify(preparedMeta));

        const receivedSet = new Set(Array.isArray(receivedIndices) ? receivedIndices : []);
        let sentCount = 0;

        for (let index = 0; index < preparedChunkFrames.length; index++) {
            if (receivedSet.has(index)) {
                continue;
            }

            if (!dataChannel || dataChannel.readyState !== "open") {
                throw new Error("Transfer channel closed while sending.");
            }

            dataChannel.send(preparedChunkFrames[index]);
            sentCount++;

            const effectiveProgress = Math.round(((index + 1) / preparedChunkFrames.length) * 100);
            setProgress(effectiveProgress);
            transferStatus.textContent = `Sending file... ${index + 1} of ${preparedChunkFrames.length}`;

            while (dataChannel.bufferedAmount > 4 * 1024 * 1024) {
                await new Promise(function (resolve) { setTimeout(resolve, 50); });
            }
        }

        dataChannel.send(JSON.stringify({
            type: "complete"
        }));

        transferStatus.textContent = sentCount > 0
            ? "Finalizing transfer..."
            : "Completing transfer...";
    }

    async function handleSenderControlMessage(data) {
        const message = safeJsonParse(data);
        if (!message || !message.type) return;

        if (message.type === "resume-state") {
            await beginChunkSendFromReceivedIndices(message.receivedIndices || []);
        }
    }

    async function startWebRtcOffer() {
        if (!activeReceiverConnectionId) {
            throw new Error("Receiver is not available yet.");
        }

        closePeerResources();

        peerConnection = window.SendSafeRtc.createPeerConnection(sessionId, signalConnection, {
            onConnectionStateChange: function (state) {
                if (state === "connecting") {
                    signalStatus.textContent = "Connecting receiver...";
                } else if (state === "connected") {
                    signalStatus.textContent = "Receiver connected.";
                } else if (state === "disconnected") {
                    signalStatus.textContent = "Receiver disconnected.";
                } else if (state === "failed") {
                    signalStatus.textContent = "Connection failed.";
                } else {
                    signalStatus.textContent = "Preparing transfer...";
                }
            },
            onIceConnectionStateChange: function (state) {
                if (state === "checking") {
                    transferStatus.textContent = "Preparing secure transfer...";
                } else if (state === "connected" || state === "completed") {
                    transferStatus.textContent = "Secure channel ready.";
                } else if (state === "failed") {
                    transferStatus.textContent = "Connection failed.";
                }
            },
            getTargetConnectionId: function () {
                return activeReceiverConnectionId;
            }
        });

        dataChannel = peerConnection.createDataChannel("sendsafe-file");
        dataChannel.binaryType = "arraybuffer";

        dataChannel.onopen = function () {
            transferStatus.textContent = "Secure transfer started.";

            clearResumeTimer();
            resumeTimer = setTimeout(async function () {
                try {
                    await beginChunkSendFromReceivedIndices([]);
                } catch (err) {
                    console.error(err);
                    transferStatus.textContent = err.message || "Transfer failed.";
                }
            }, RESUME_WAIT_MS);
        };

        dataChannel.onclose = function () {
            if (transferCompleted) return;
            transferStatus.textContent = "Transfer closed.";
        };

        dataChannel.onerror = function () {
            if (transferCompleted) return;
            transferStatus.textContent = "Transfer error.";
        };

        dataChannel.onmessage = async function (event) {
            try {
                if (typeof event.data === "string") {
                    await handleSenderControlMessage(event.data);
                }
            } catch (err) {
                console.error(err);
                transferStatus.textContent = err.message || "Transfer message error.";
            }
        };

        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);

        await signalConnection.invoke("SendOffer", activeReceiverConnectionId, JSON.stringify(peerConnection.localDescription));
        transferStatus.textContent = "Preparing file transfer...";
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

        signalConnection.on("PeerJoined", async function (payload) {
            try {
                if (!payload || payload.sessionId !== sessionId) return;

                if (payload.role === "sender") {
                    mySenderConnectionId = payload.connectionId;
                    return;
                }

                if (payload.role === "receiver") {
                    const newReceiverConnectionId = payload.connectionId;
                    if (!newReceiverConnectionId) return;

                    const latestMeta = await refreshTransferMeta();
                    if (latestMeta && latestMeta.downloadCount >= latestMeta.maxDownloads) {
                        transferStatus.textContent = "Download limit reached.";
                        return;
                    }

                    activeReceiverConnectionId = newReceiverConnectionId;
                    signalStatus.textContent = "Receiver joined.";
                    transferStatus.textContent = "Preparing file transfer...";
                    setProgress(0);

                    await startWebRtcOffer();
                }
            } catch (err) {
                console.error(err);
                if (transferCompleted) return;
                signalStatus.textContent = "Could not continue this transfer.";
            }
        });

        signalConnection.on("ReceiveAnswer", async function (answerJson, sourceConnectionId) {
            try {
                if (sourceConnectionId) {
                    activeReceiverConnectionId = sourceConnectionId;
                }

                if (!peerConnection) return;

                const answer = JSON.parse(answerJson);
                await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
                signalStatus.textContent = "Receiver connected.";
            } catch (err) {
                console.error(err);
                if (transferCompleted) return;
                signalStatus.textContent = "Could not complete the connection.";
            }
        });

        signalConnection.on("ReceiveIceCandidate", async function (candidateJson, sourceConnectionId) {
            try {
                if (sourceConnectionId) {
                    activeReceiverConnectionId = sourceConnectionId;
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

        signalConnection.on("TransferFailed", function (payload) {
            if (transferCompleted) return;

            transferStatus.textContent = payload?.message || "Transfer failed.";
            window.SendSafeNotify.error(payload?.message || "Transfer failed.");

            closePeerResources();
            activeReceiverConnectionId = null;
        });

        signalConnection.on("TransferCompleted", async function () {
            transferCompleted = true;

            transferStatus.textContent = "Transfer complete.";
            signalStatus.textContent = "File delivered securely.";
            expiryCountdown.textContent = "Completed";
            setProgress(100);

            try {
                const latestMeta = await refreshTransferMeta();
                if (latestMeta) {
                    transferMeta = latestMeta;
                }
            } catch (err) {
                console.error(err);
            }

            const senderAckSessionId = document.getElementById("senderAckSessionId");
            const senderAckDownloadUsage = document.getElementById("senderAckDownloadUsage");
            const senderCompleteModalEl = document.getElementById("senderCompleteModal");

            if (senderAckSessionId) {
                senderAckSessionId.textContent = sessionId || "N/A";
            }

            const maxDownloadsValue = transferMeta?.maxDownloads || parseInt(maxDownloads?.value || "1", 10) || 1;
            const actualDownloadCount = Math.max(1, transferMeta?.downloadCount || 0);

            downloadUsageText.textContent = `${actualDownloadCount} / ${maxDownloadsValue}`;

            if (senderAckDownloadUsage) {
                senderAckDownloadUsage.textContent = `${actualDownloadCount} / ${maxDownloadsValue}`;
            }

            if (senderCompleteModalEl && window.bootstrap) {
                const senderCompleteModal = new bootstrap.Modal(senderCompleteModalEl, {
                    backdrop: "static",
                    keyboard: false
                });
                senderCompleteModal.show();
            }

            closePeerResources();
            activeReceiverConnectionId = null;
        });

        await signalConnection.start();
        await signalConnection.invoke("JoinSession", sessionId, "sender");

        signalStatus.textContent = "Ready to send.";
    }

    function copyLink() {
        const text = secureLinkText.value || "";
        if (!text) return;

        navigator.clipboard.writeText(text)
            .then(function () {
                window.SendSafeNotify.success("Secure link copied.");
            })
            .catch(function () {
                window.SendSafeNotify.error("Could not copy secure link.");
            });
    }

    function generateQr() {
        const value = secureLinkText.value || "";
        if (!value) {
            window.SendSafeNotify.error("Secure link is empty.");
            return;
        }

        if (qrWrap) {
            qrWrap.style.display = "none";
        }

        if (qrEmptyState) {
            qrEmptyState.style.display = "";
            qrEmptyState.textContent = "Generating QR code...";
        }

        qrImage.onload = function () {
            if (qrWrap) {
                qrWrap.style.display = "block";
            }

            if (qrEmptyState) {
                qrEmptyState.style.display = "none";
            }

            window.SendSafeNotify.info("QR code generated.");
        };

        qrImage.onerror = function () {
            if (qrWrap) {
                qrWrap.style.display = "none";
            }

            if (qrEmptyState) {
                qrEmptyState.style.display = "";
                qrEmptyState.textContent = "QR code could not be loaded.";
            }

            window.SendSafeNotify.error("QR code could not be loaded.");
        };

        qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(value)}&t=${Date.now()}`;
    }

    async function onCreateLinkClicked() {
        try {
            btnCreateLink.disabled = true;
            resetUiForNewSession();

            await createTransfer();
            await joinSignalSession();

            transferStatus.textContent = "Waiting for receiver...";
            window.SendSafeNotify.success("Secure link created.");
        } catch (err) {
            console.error(err);
            signalStatus.textContent = err.message || "Unable to create secure link.";
            window.SendSafeNotify.error(err.message || "Unable to create secure link.");
        } finally {
            btnCreateLink.disabled = false;
        }
    }

    function init() {
        btnCreateLink.addEventListener("click", onCreateLinkClicked);
        btnResetSession.addEventListener("click", resetUiForNewSession);
        btnCopyLink.addEventListener("click", copyLink);
        btnGenerateQr.addEventListener("click", generateQr);

        if (btnExportQr) {
            btnExportQr.addEventListener("click", function () {
                if (!qrImage || !qrImage.src) return;

                const link = document.createElement("a");
                link.href = qrImage.src;
                link.download = "SendSafe_QR.png";
                document.body.appendChild(link);
                link.click();
                link.remove();
            });
        }

        if (btnCreateOwnAfterSend && btnResetSession) {
            btnCreateOwnAfterSend.addEventListener("click", function () {
                btnResetSession.click();
                window.scrollTo({ top: 0, behavior: "smooth" });
            });
        }

        setProgress(0);
    }

    init();

    return {
        init: init
    };
})();