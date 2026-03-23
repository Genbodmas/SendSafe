using System.ComponentModel.DataAnnotations;

namespace SendSafe.Web.Models.Requests
{
    public class JoinVaultSessionRequest
    {
        [Required]
        public string SessionId { get; set; } = string.Empty;
    }
}