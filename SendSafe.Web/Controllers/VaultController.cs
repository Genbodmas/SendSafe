using Microsoft.AspNetCore.Mvc;
using SendSafe.Web.Interfaces;
using SendSafe.Web.Utils;

namespace SendSafe.Web.Controllers
{
    public class VaultController : Controller
    {
        private readonly IVaultSessionService _vaultSessionService;

        public VaultController(IVaultSessionService vaultSessionService)
        {
            _vaultSessionService = vaultSessionService;
        }

        public IActionResult Index()
        {
            try
            {
                return View();
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultController.Index :: {ex}");
                throw;
            }
        }

        [HttpGet]
        public async Task<IActionResult> Receive(string id)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(id))
                {
                    return RedirectToAction("Invalid", new
                    {
                        message = "This secure link is no longer valid."
                    });
                }

                var result = await _vaultSessionService.GetSessionAsync(id);

                if (result == null || !result.IsSuccessful || result.Data == null)
                {
                    return RedirectToAction("Invalid", new
                    {
                        message = result?.Message ?? "This secure link is no longer valid."
                    });
                }

                var session = result.Data;

                if (session.IsConsumed)
                {
                    return RedirectToAction("Invalid", new
                    {
                        message = "This secure link has already been used."
                    });
                }

                if (session.DownloadCount >= session.MaxDownloads)
                {
                    return RedirectToAction("Invalid", new
                    {
                        message = "This secure link has reached its download limit."
                    });
                }

                if (session.ExpiresAtUtc <= DateTime.UtcNow)
                {
                    return RedirectToAction("Invalid", new
                    {
                        message = "This secure link has expired."
                    });
                }

                ViewBag.SessionId = id;
                return View();
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultController.Receive :: SessionId={id} :: {ex}");
                return RedirectToAction("Invalid", new
                {
                    message = "This secure link is no longer available."
                });
            }
        }

        [HttpGet]
        public IActionResult Invalid(string? message = null)
        {
            try
            {
                ViewBag.Message = string.IsNullOrWhiteSpace(message)
                    ? "This secure link is no longer valid."
                    : message;

                return View();
            }
            catch (Exception ex)
            {
                ServiceUtil.WriteToFile($"SendSafe Error :: VaultController.Invalid :: {ex}");
                throw;
            }
        }
    }
}