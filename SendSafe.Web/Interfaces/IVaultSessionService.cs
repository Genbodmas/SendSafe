using SendSafe.Web.Models.Requests;
using SendSafe.Web.Models.Responses;

namespace SendSafe.Web.Interfaces
{
    public interface IVaultSessionService
    {
        Task<ApiResponse<CreateVaultSessionResponse>> CreateSessionAsync(CreateVaultSessionRequest request);
        Task<ApiResponse<VaultSessionResponse>> GetSessionAsync(string sessionId);
        Task<ApiResponse<string>> MarkSenderConnectedAsync(string sessionId, string connectionId);
        Task<ApiResponse<string>> MarkReceiverConnectedAsync(string sessionId, string connectionId);
        Task<ApiResponse<string>> ConsumeSessionAsync(string sessionId, string? actualChecksum = null);
        Task<ApiResponse<string>> VerifyReceiverEmailAsync(VerifyReceiverRequest request);
        Task<int> CleanupExpiredSessionsAsync();
    }
}