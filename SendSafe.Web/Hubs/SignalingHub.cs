using Microsoft.AspNetCore.SignalR;
using SendSafe.Web.Interfaces;
using SendSafe.Web.Utils;

namespace SendSafe.Web.Hubs
{
    public class SignalingHub : Hub
    {
        private readonly IVaultSessionService _vaultSessionService;

        public SignalingHub(IVaultSessionService vaultSessionService)
        {
            _vaultSessionService = vaultSessionService;
        }

        public async Task JoinSession(string sessionId, string role)
        {
            try
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, sessionId);

                if (role.Equals("sender", StringComparison.OrdinalIgnoreCase))
                {
                    await _vaultSessionService.MarkSenderConnectedAsync(sessionId, Context.ConnectionId);
                }
                else if (role.Equals("receiver", StringComparison.OrdinalIgnoreCase))
                {
                    await _vaultSessionService.MarkReceiverConnectedAsync(sessionId, Context.ConnectionId);
                }

                await Clients.Group(sessionId).SendAsync("PeerJoined", new
                {
                    sessionId,
                    role,
                    connectionId = Context.ConnectionId
                });
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: SignalingHub.JoinSession :: SessionId={sessionId} :: Role={role} :: {ex}");
                throw;
            }
        }

        public async Task SendOffer(string targetConnectionId, string offer)
        {
            try
            {
                await Clients.Client(targetConnectionId).SendAsync("ReceiveOffer", offer, Context.ConnectionId);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: SignalingHub.SendOffer :: Target={targetConnectionId} :: {ex}");
                throw;
            }
        }

        public async Task SendAnswer(string targetConnectionId, string answer)
        {
            try
            {
                await Clients.Client(targetConnectionId).SendAsync("ReceiveAnswer", answer, Context.ConnectionId);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: SignalingHub.SendAnswer :: Target={targetConnectionId} :: {ex}");
                throw;
            }
        }

        public async Task SendIceCandidate(string targetConnectionId, string candidate)
        {
            try
            {
                await Clients.Client(targetConnectionId).SendAsync("ReceiveIceCandidate", candidate, Context.ConnectionId);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: SignalingHub.SendIceCandidate :: Target={targetConnectionId} :: {ex}");
                throw;
            }
        }

        public async Task NotifyTransferCompleted(string senderConnectionId, string receiverConnectionId, string sessionId)
        {
            try
            {
                await Clients.Client(senderConnectionId).SendAsync("TransferCompleted", new
                {
                    sessionId,
                    receiverConnectionId
                });

                await Clients.Client(receiverConnectionId).SendAsync("TransferCompleted", new
                {
                    sessionId,
                    receiverConnectionId
                });
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: SignalingHub.NotifyTransferCompleted :: SessionId={sessionId} :: {ex}");
                throw;
            }
        }

        public async Task NotifyTransferFailed(string senderConnectionId, string receiverConnectionId, string sessionId, string message)
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(senderConnectionId))
                {
                    await Clients.Client(senderConnectionId).SendAsync("TransferFailed", new
                    {
                        sessionId,
                        receiverConnectionId,
                        message
                    });
                }

                if (!string.IsNullOrWhiteSpace(receiverConnectionId))
                {
                    await Clients.Client(receiverConnectionId).SendAsync("TransferFailed", new
                    {
                        sessionId,
                        receiverConnectionId,
                        message
                    });
                }
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: SignalingHub.NotifyTransferFailed :: SessionId={sessionId} :: {ex}");
                throw;
            }
        }
    }
}