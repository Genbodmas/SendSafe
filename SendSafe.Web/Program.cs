using Microsoft.EntityFrameworkCore;
using SendSafe.Web.BackgroundServices;
using SendSafe.Web.Data;
using SendSafe.Web.Hubs;
using SendSafe.Web.Implementations;
using SendSafe.Web.Interfaces;
using SendSafe.Web.Utils;

var builder = WebApplication.CreateBuilder(args);

try
{
    builder.Services.AddControllersWithViews();
    builder.Services.AddSignalR();

    builder.Services.AddDbContext<ApplicationDbContext>(options =>
        options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));

    builder.Services.AddScoped<IVaultSessionService, VaultSessionService>();
    builder.Services.AddHostedService<VaultSessionCleanupService>();
}
catch (Exception ex)
{
    ServiceUtil.WriteToFile($"SendSafe Startup Error :: Service registration :: {ex}");
    throw;
}

var app = builder.Build();

try
{
    if (!app.Environment.IsDevelopment())
    {
        app.UseExceptionHandler("/Home/Error");
        app.UseHsts();
    }

    app.UseHttpsRedirection();
    app.UseStaticFiles();

    app.UseRouting();

    app.UseAuthorization();

    app.MapHub<SignalingHub>("/hubs/signaling");

    app.MapControllerRoute(
        name: "default",
        pattern: "{controller=Vault}/{action=Index}/{id?}");

    app.MapControllers();

    app.Run();
}
catch (Exception ex)
{
    ServiceUtil.WriteToFile($"SendSafe Startup Error :: App pipeline :: {ex}");
    throw;
}