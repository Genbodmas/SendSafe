window.SendSafeUi = (function () {
    "use strict";

    function ensureContainer() {
        let container = document.getElementById("sendSafeToastContainer");
        if (!container) {
            container = document.createElement("div");
            container.id = "sendSafeToastContainer";
            container.className = "sendsafe-toast-container";
            document.body.appendChild(container);
        }
        return container;
    }

    function notify(type, title, message, timeoutMs) {
        const container = ensureContainer();
        const toast = document.createElement("div");
        toast.className = `sendsafe-toast sendsafe-toast-${type || "info"}`;

        const titleEl = document.createElement("div");
        titleEl.className = "sendsafe-toast-title";
        titleEl.textContent = title || "Notice";

        const messageEl = document.createElement("div");
        messageEl.className = "sendsafe-toast-message";
        messageEl.textContent = message || "";

        toast.appendChild(titleEl);
        toast.appendChild(messageEl);
        container.appendChild(toast);

        const removeAfter = timeoutMs || 3500;
        setTimeout(function () {
            toast.remove();
        }, removeAfter);
    }

    return {
        notify
    };
})();