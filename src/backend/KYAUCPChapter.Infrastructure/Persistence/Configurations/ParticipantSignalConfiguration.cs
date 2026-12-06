using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Signals;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KYAUCPChapter.Infrastructure.Persistence.Configurations;

internal sealed class ParticipantSignalConfiguration : IEntityTypeConfiguration<ParticipantSignal>
{
    public void Configure(EntityTypeBuilder<ParticipantSignal> builder)
    {
        builder.ToTable("ParticipantSignals", table => table.HasCheckConstraint(
            "CK_ParticipantSignals_Duration",
            "`DurationSeconds` IS NULL OR (`Kind` = 'WindowLeave' AND `DurationSeconds` >= 3)"));
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).ValueGeneratedNever();
        builder.Ignore(s => s.IsOpen);
        builder.HasIndex(s => new { s.ContestId, s.RegistrationId });

        builder.HasOne<Contest>().WithMany().HasForeignKey(s => s.ContestId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<ContestRegistration>().WithMany().HasForeignKey(s => s.RegistrationId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}
