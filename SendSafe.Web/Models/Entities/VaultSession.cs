using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SendSafe.Web.Models.Entities
{
    [Table("VaultSessions")]
    public class VaultSession
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [MaxLength(100)]
        public string SessionId { get; set; } = Guid.NewGuid().ToString("N");

        [MaxLength(100)]
        public string? TransferId { get; set; }

        [MaxLength(255)]
        public string? FileName { get; set; }

        public long? FileSize { get; set; }

        [MaxLength(255)]
        public string? ContentType { get; set; }

        [MaxLength(255)]
        public string? AllowedReceiverEmail { get; set; }

        public bool ReceiverEmailVerified { get; set; } = false;

        [MaxLength(200)]
        public string? ExpectedChecksum { get; set; }

        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

        public DateTime ExpiresAtUtc { get; set; }

        public bool IsConsumed { get; set; } = false;

        public DateTime? ConsumedAtUtc { get; set; }

        public DateTime? CompletedAtUtc { get; set; }

        public int MaxDownloads { get; set; } = 1;

        public int DownloadCount { get; set; } = 0;

        public int? LastChunkIndexReceived { get; set; }

        [MaxLength(150)]
        public string Status { get; set; } = "Created";

        [MaxLength(100)]
        public string? SenderConnectionId { get; set; }

        [MaxLength(100)]
        public string? ReceiverConnectionId { get; set; }
    }
}