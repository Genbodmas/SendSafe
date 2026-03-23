using Microsoft.AspNetCore.Mvc;
using SendSafe.Web.Interfaces;
using SendSafe.Web.Models.Requests;
using SendSafe.Web.Utils;

namespace SendSafe.Web.Controllers
{
    [ApiController]
    [Route("api/vault")]
    public class VaultApiController : ControllerBase
    {
        private readonly IVaultSessionService _vaultSessionService;

        public VaultApiController(IVaultSessionService vaultSessionService)
        {
            _vaultSessionService = vaultSessionService;
        }


        [HttpPost("session")]
        public async Task<IActionResult> CreateSession([FromBody] CreateVaultSessionRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(new
                    {
                        statusCode = "400",
                        message = "Invalid request.",
                        isSuccessful = false,
                        data = ModelState
                    });
                }

                var result = await _vaultSessionService.CreateSessionAsync(request);

                if (!result.IsSuccessful)
                    return StatusCode(Convert.ToInt32(result.StatusCode), result);

                return Ok(result);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultApiController.CreateSession :: {ex}");
                return StatusCode(500, new
                {
                    statusCode = "500",
                    message = "Internal server error.",
                    isSuccessful = false,
                    data = (object?)null
                });
            }
        }

        [HttpGet("session/{sessionId}")]
        public async Task<IActionResult> GetSession(string sessionId)
        {
            try
            {
                var result = await _vaultSessionService.GetSessionAsync(sessionId);

                if (!result.IsSuccessful)
                    return StatusCode(Convert.ToInt32(result.StatusCode), result);

                return Ok(result);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultApiController.GetSession :: SessionId={sessionId} :: {ex}");
                return StatusCode(500, new
                {
                    statusCode = "500",
                    message = "Internal server error.",
                    isSuccessful = false,
                    data = (object?)null
                });
            }
        }

        [HttpPost("session/{sessionId}/consume")]
        public async Task<IActionResult> ConsumeSession(string sessionId, [FromBody] Dictionary<string, string>? body = null)
        {
            try
            {
                string? checksum = null;

                if (body != null && body.ContainsKey("checksum"))
                {
                    checksum = body["checksum"];
                }

                var result = await _vaultSessionService.ConsumeSessionAsync(sessionId, checksum);

                if (!result.IsSuccessful)
                    return StatusCode(Convert.ToInt32(result.StatusCode), result);

                return Ok(result);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultApiController.ConsumeSession :: SessionId={sessionId} :: {ex}");
                return StatusCode(500, new
                {
                    statusCode = "500",
                    message = "Internal server error.",
                    isSuccessful = false,
                    data = (object?)null
                });
            }
        }

        [HttpPost("session/verify-receiver")]
        public async Task<IActionResult> VerifyReceiver([FromBody] VerifyReceiverRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(new
                    {
                        statusCode = "400",
                        message = "Invalid request.",
                        isSuccessful = false,
                        data = ModelState
                    });
                }

                var result = await _vaultSessionService.VerifyReceiverEmailAsync(request);

                if (!result.IsSuccessful)
                    return StatusCode(Convert.ToInt32(result.StatusCode), result);

                return Ok(result);
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultApiController.VerifyReceiver :: SessionId={request.SessionId} :: {ex}");
                return StatusCode(500, new
                {
                    statusCode = "500",
                    message = "Internal server error.",
                    isSuccessful = false,
                    data = (object?)null
                });
            }
        }
    }
}