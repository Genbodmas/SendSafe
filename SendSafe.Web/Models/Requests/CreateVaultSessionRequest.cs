using System.ComponentModel.DataAnnotations;

namespace SendSafe.Web.Models.Requests
{
    public class CreateVaultSessionRequest
    {
        [Required]
        public string FileName { get; set; } = string.Empty;

        public long FileSize { get; set; }

        public string? ContentType { get; set; }

        public int ExpiryMinutes { get; set; } = 15;

        public string? AllowedReceiverEmail { get; set; }

        public int MaxDownloads { get; set; } = 1;

        public string? ExpectedChecksum { get; set; }
    }
}