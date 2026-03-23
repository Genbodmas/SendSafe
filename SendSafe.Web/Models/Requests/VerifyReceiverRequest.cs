using System.ComponentModel.DataAnnotations;

namespace SendSafe.Web.Models.Requests
{
    public class VerifyReceiverRequest
    {
        [Required]
        public string SessionId { get; set; } = string.Empty;

        [Required]
        [EmailAddress]
        public string ReceiverEmail { get; set; } = string.Empty;
    }
}