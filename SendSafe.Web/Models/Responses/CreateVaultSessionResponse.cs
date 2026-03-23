namespace SendSafe.Web.Models.Responses
{
    public class CreateVaultSessionResponse
    {
        public string SessionId { get; set; } = string.Empty;
        public string TransferId { get; set; } = string.Empty;
        public string ReceivePath { get; set; } = string.Empty;
        public DateTime ExpiresAtUtc { get; set; }
        public bool IsConsumed { get; set; }
        public int MaxDownloads { get; set; }
        public int DownloadCount { get; set; }
        public string Status { get; set; } = string.Empty;
    }
}