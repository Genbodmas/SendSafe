window.SendSafeRtc = (function () {
    "use strict";

    function getRtcConfig() {
        if (window.SendSafeRtcConfig && Array.isArray(window.SendSafeRtcConfig.iceServers) && window.SendSafeRtcConfig.iceServers.length) {
            return {
                iceServers: window.SendSafeRtcConfig.iceServers
            };
        }

        return {
            iceServers: [
                { urls: "stun:stun.l.google.com:19302" }
            ]
        };
    }

    function createPeerConnection(sessionId, signalConnection, options) {
        const pc = new RTCPeerConnection(getRtcConfig());

        pc.onicecandidate = async function (event) {
            try {
                if (event.candidate && options && typeof options.getTargetConnectionId === "function") {
                    const targetConnectionId = options.getTargetConnectionId();
                    if (targetConnectionId) {
                        await signalConnection.invoke("SendIceCandidate", targetConnectionId, JSON.stringify(event.candidate));
                    }
                }
            } catch (err) {
                console.error("ICE send failed", err);
            }
        };

        pc.onconnectionstatechange = function () {
            if (options && typeof options.onConnectionStateChange === "function") {
                options.onConnectionStateChange(pc.connectionState);
            }
        };

        pc.oniceconnectionstatechange = function () {
            if (options && typeof options.onIceConnectionStateChange === "function") {
                options.onIceConnectionStateChange(pc.iceConnectionState);
            }
        };

        pc.onicegatheringstatechange = function () {
            if (options && typeof options.onIceGatheringStateChange === "function") {
                options.onIceGatheringStateChange(pc.iceGatheringState);
            }
        };

        pc.onsignalingstatechange = function () {
            if (options && typeof options.onSignalingStateChange === "function") {
                options.onSignalingStateChange(pc.signalingState);
            }
        };

        return pc;
    }

    return {
        createPeerConnection
    };
})();