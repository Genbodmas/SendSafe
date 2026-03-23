using Microsoft.EntityFrameworkCore;
using SendSafe.Web.Data;
using SendSafe.Web.Interfaces;
using SendSafe.Web.Models.Entities;
using SendSafe.Web.Models.Requests;
using SendSafe.Web.Models.Responses;
using SendSafe.Web.Utils;

namespace SendSafe.Web.Implementations
{
    public class VaultSessionService : IVaultSessionService
    {
        private readonly ApplicationDbContext _context;

        public VaultSessionService(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<ApiResponse<CreateVaultSessionResponse>> CreateSessionAsync(CreateVaultSessionRequest request)
        {
            var response = new ApiResponse<CreateVaultSessionResponse>();

            try
            {
                int expiryMinutes = request.ExpiryMinutes <= 0 ? 15 : request.ExpiryMinutes;
                int maxDownloads = request.MaxDownloads <= 0 ? 1 : request.MaxDownloads;

                var session = new VaultSession
                {
                    SessionId = Guid.NewGuid().ToString("N"),
                    TransferId = Guid.NewGuid().ToString("N"),
                    FileName = request.FileName,
                    FileSize = request.FileSize,
                    ContentType = request.ContentType,
                    AllowedReceiverEmail = string.IsNullOrWhiteSpace(request.AllowedReceiverEmail) ? null : request.AllowedReceiverEmail.Trim(),
                    ExpectedChecksum = string.IsNullOrWhiteSpace(request.ExpectedChecksum) ? null : request.ExpectedChecksum.Trim(),
                    CreatedAtUtc = DateTime.UtcNow,
                    ExpiresAtUtc = DateTime.UtcNow.AddMinutes(expiryMinutes),
                    Status = "Created",
                    IsConsumed = false,
                    DownloadCount = 0,
                    MaxDownloads = maxDownloads
                };

                await _context.VaultSessions.AddAsync(session);
                await _context.SaveChangesAsync();

                response.Data = new CreateVaultSessionResponse
                {
                    SessionId = session.SessionId,
                    TransferId = session.TransferId ?? string.Empty,
                    ReceivePath = $"/Vault/Receive/{session.SessionId}",
                    ExpiresAtUtc = session.ExpiresAtUtc,
                    IsConsumed = session.IsConsumed,
                    MaxDownloads = session.MaxDownloads,
                    DownloadCount = session.DownloadCount,
                    Status = session.Status
                };
                response.Message = "Vault session created successfully.";
                response.StatusCode = "200";
                response.IsSuccessful = true;
            }
            catch (Exception ex)
            {
                response.StatusCode = "500";
                response.Message = "Failed to create vault session.";
                response.IsSuccessful = false;
                ServiceUtil.WriteToFile($"SendSafe Error :: CreateSessionAsync :: {ex}");
            }

            return response;
        }

        public async Task<ApiResponse<VaultSessionResponse>> GetSessionAsync(string sessionId)
        {
            var response = new ApiResponse<VaultSessionResponse>();

            try
            {
                var session = await _context.VaultSessions
                    .AsNoTracking()
                    .FirstOrDefaultAsync(x => x.SessionId == sessionId);

                if (session == null)
                {
                    response.StatusCode = "404";
                    response.Message = "Vault session not found.";
                    response.IsSuccessful = false;
                    return response;
                }

                if (session.ExpiresAtUtc <= DateTime.UtcNow)
                {
                    response.StatusCode = "410";
                    response.Message = "Vault session has expired.";
                    response.IsSuccessful = false;
                    return response;
                }

                if (session.DownloadCount >= session.MaxDownloads)
                {
                    response.StatusCode = "410";
                    response.Message = "Vault session is no longer available.";
                    response.IsSuccessful = false;
                    return response;
                }

                response.Data = new VaultSessionResponse
                {
                    SessionId = session.SessionId,
                    TransferId = session.TransferId,
                    FileName = session.FileName,
                    FileSize = session.FileSize,
                    ContentType = session.ContentType,
                    AllowedReceiverEmail = session.AllowedReceiverEmail,
                    ExpectedChecksum = session.ExpectedChecksum,
                    CreatedAtUtc = session.CreatedAtUtc,
                    ExpiresAtUtc = session.ExpiresAtUtc,
                    IsConsumed = session.IsConsumed,
                    DownloadCount = session.DownloadCount,
                    MaxDownloads = session.MaxDownloads,
                    Status = session.Status
                };
                response.StatusCode = "200";
                response.Message = "Vault session retrieved successfully.";
                response.IsSuccessful = true;
            }
            catch (Exception ex)
            {
                response.StatusCode = "500";
                response.Message = "Failed to retrieve vault session.";
                response.IsSuccessful = false;
                ServiceUtil.WriteToFile($"SendSafe Error :: GetSessionAsync :: SessionId={sessionId} :: {ex}");
            }

            return response;
        }

        public async Task<ApiResponse<string>> MarkSenderConnectedAsync(string sessionId, string connectionId)
        {
            var response = new ApiResponse<string>();

            try
            {
                var session = await _context.VaultSessions.FirstOrDefaultAsync(x => x.SessionId == sessionId);

                if (session == null)
                {
                    response.StatusCode = "404";
                    response.Message = "Vault session not found.";
                    response.IsSuccessful = false;
                    return response;
                }

                session.SenderConnectionId = connectionId;
                session.Status = "SenderConnected";

                await _context.SaveChangesAsync();

                response.StatusCode = "200";
                response.Message = "Sender connected.";
                response.IsSuccessful = true;
                response.Data = connectionId;
            }
            catch (Exception ex)
            {
                response.StatusCode = "500";
                response.Message = "Failed to mark sender connection.";
                response.IsSuccessful = false;
                ServiceUtil.WriteToFile($"SendSafe Error :: MarkSenderConnectedAsync :: SessionId={sessionId} :: {ex}");
            }

            return response;
        }

        public async Task<ApiResponse<string>> MarkReceiverConnectedAsync(string sessionId, string connectionId)
        {
            var response = new ApiResponse<string>();

            try
            {
                var session = await _context.VaultSessions.FirstOrDefaultAsync(x => x.SessionId == sessionId);

                if (session == null)
                {
                    response.StatusCode = "404";
                    response.Message = "Vault session not found.";
                    response.IsSuccessful = false;
                    return response;
                }

                session.ReceiverConnectionId = connectionId;
                session.Status = "ReceiverConnected";

                await _context.SaveChangesAsync();

                response.StatusCode = "200";
                response.Message = "Receiver connected.";
                response.IsSuccessful = true;
                response.Data = connectionId;
            }
            catch (Exception ex)
            {
                response.StatusCode = "500";
                response.Message = "Failed to mark receiver connection.";
                response.IsSuccessful = false;
                ServiceUtil.WriteToFile($"SendSafe Error :: MarkReceiverConnectedAsync :: SessionId={sessionId} :: {ex}");
            }

            return response;
        }

        public async Task<ApiResponse<string>> VerifyReceiverEmailAsync(VerifyReceiverRequest request)
        {
            var response = new ApiResponse<string>();

            try
            {
                var session = await _context.VaultSessions.FirstOrDefaultAsync(x => x.SessionId == request.SessionId);

                if (session == null)
                {
                    response.StatusCode = "404";
                    response.Message = "Vault session not found.";
                    response.IsSuccessful = false;
                    return response;
                }

                if (string.IsNullOrWhiteSpace(session.AllowedReceiverEmail))
                {
                    response.StatusCode = "200";
                    response.Message = "No receiver email restriction.";
                    response.IsSuccessful = true;
                    response.Data = "Allowed";
                    return response;
                }

                var allowedEmails = session.AllowedReceiverEmail
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(x => x.Trim())
                .ToList();

                bool isAllowed = allowedEmails.Any(x =>
                    string.Equals(x, request.ReceiverEmail.Trim(), StringComparison.OrdinalIgnoreCase));

                if (!isAllowed)
                {
                    response.StatusCode = "403";
                    response.Message = "Receiver email is not authorized for this link.";
                    response.IsSuccessful = false;
                    return response;
                }

                session.ReceiverEmailVerified = true;
                await _context.SaveChangesAsync();

                response.StatusCode = "200";
                response.Message = "Receiver email verified.";
                response.IsSuccessful = true;
                response.Data = "Allowed";
            }
            catch (Exception ex)
            {
                response.StatusCode = "500";
                response.Message = "Failed to verify receiver email.";
                response.IsSuccessful = false;
                ServiceUtil.WriteToFile($"SendSafe Error :: VerifyReceiverEmailAsync :: SessionId={request.SessionId} :: {ex}");
            }

            return response;
        }

        public async Task<ApiResponse<string>> ConsumeSessionAsync(string sessionId, string? actualChecksum = null)
        {
            var response = new ApiResponse<string>();

            try
            {
                var session = await _context.VaultSessions.FirstOrDefaultAsync(x => x.SessionId == sessionId);

                if (session == null)
                {
                    response.StatusCode = "404";
                    response.Message = "Vault session not found.";
                    response.IsSuccessful = false;
                    return response;
                }

                if (!string.IsNullOrWhiteSpace(session.ExpectedChecksum) &&
                    !string.IsNullOrWhiteSpace(actualChecksum) &&
                    !string.Equals(session.ExpectedChecksum.Trim(), actualChecksum.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    response.StatusCode = "400";
                    response.Message = "Checksum verification failed.";
                    response.IsSuccessful = false;
                    return response;
                }

                session.DownloadCount += 1;
                session.CompletedAtUtc = DateTime.UtcNow;
                session.Status = "Completed";

                if (session.DownloadCount >= session.MaxDownloads)
                {
                    session.IsConsumed = true;
                    session.ConsumedAtUtc = DateTime.UtcNow;
                    session.Status = "Consumed";
                }

                await _context.SaveChangesAsync();

                response.StatusCode = "200";
                response.Message = "Vault session consumed successfully.";
                response.IsSuccessful = true;
                response.Data = sessionId;
            }
            catch (Exception ex)
            {
                response.StatusCode = "500";
                response.Message = "Failed to consume vault session.";
                response.IsSuccessful = false;
                ServiceUtil.WriteToFile($"SendSafe Error :: ConsumeSessionAsync :: SessionId={sessionId} :: {ex}");
            }

            return response;
        }

        public async Task<int> CleanupExpiredSessionsAsync()
        {
            try
            {
                var expiredSessions = await _context.VaultSessions
                    .Where(x => x.ExpiresAtUtc <= DateTime.UtcNow)
                    .ToListAsync();

                if (!expiredSessions.Any())
                    return 0;

                _context.VaultSessions.RemoveRange(expiredSessions);
                await _context.SaveChangesAsync();

                return expiredSessions.Count;
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: CleanupExpiredSessionsAsync :: {ex}");
                return 0;
            }
        }
    }
}