using Microsoft.EntityFrameworkCore;
using SendSafe.Web.Models.Entities;

namespace SendSafe.Web.Data
{
    public class ApplicationDbContext : DbContext
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options)
            : base(options)
        {
        }

        public DbSet<VaultSession> VaultSessions => Set<VaultSession>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.Entity<VaultSession>(entity =>
            {
                entity.HasIndex(x => x.SessionId).IsUnique();
                entity.Property(x => x.SessionId).HasMaxLength(100).IsRequired();
                entity.Property(x => x.Status).HasMaxLength(150).IsRequired();
            });
        }
    }
}