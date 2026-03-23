namespace SendSafe.Web.Models.Responses
{
    public class VaultSessionResponse
    {
        public string SessionId { get; set; } = string.Empty;
        public string? TransferId { get; set; }
        public string? FileName { get; set; }
        public long? FileSize { get; set; }
        public string? ContentType { get; set; }
        public string? AllowedReceiverEmail { get; set; }
        public string? ExpectedChecksum { get; set; }
        public DateTime CreatedAtUtc { get; set; }
        public DateTime ExpiresAtUtc { get; set; }
        public bool IsConsumed { get; set; }
        public int DownloadCount { get; set; }
        public int MaxDownloads { get; set; }
        public string Status { get; set; } = string.Empty;
    }
}