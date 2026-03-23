using SendSafe.Web.Interfaces;
using SendSafe.Web.Utils;

namespace SendSafe.Web.BackgroundServices
{
    public class VaultSessionCleanupService : BackgroundService
    {
        private readonly IServiceProvider _serviceProvider;

        public VaultSessionCleanupService(IServiceProvider serviceProvider)
        {
            _serviceProvider = serviceProvider;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    using var scope = _serviceProvider.CreateScope();
                    var service = scope.ServiceProvider.GetRequiredService<IVaultSessionService>();

                    int deletedCount = await service.CleanupExpiredSessionsAsync();

                    if (deletedCount > 0)
                    {
                        ServiceUtil.WriteToFile($"SendSafe Cleanup :: Removed {deletedCount} expired or consumed session records.");
                    }
                }
                catch (Exception ex)
                {
                    ServiceUtil.WriteToFile($"SendSafe Error :: VaultSessionCleanupService :: {ex}");
                }

                await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken);
            }
        }
    }
}