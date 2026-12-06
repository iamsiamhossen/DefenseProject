using KYAUCPChapter.Core.Domain.Clarifications;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KYAUCPChapter.Infrastructure.Persistence.Configurations;

internal sealed class ClarificationConfiguration : IEntityTypeConfiguration<Clarification>
{
    public void Configure(EntityTypeBuilder<Clarification> builder)
    {
        builder.ToTable("Clarifications", table => table.HasCheckConstraint(
            "CK_Clarifications_QuestionOrAnnouncement",
            "(`RegistrationId` IS NULL AND `Question` IS NULL AND `Answer` IS NOT NULL) OR (`RegistrationId` IS NOT NULL AND `Question` IS NOT NULL)"));
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Id).ValueGeneratedNever();
        builder.Property(c => c.Question).HasMaxLength(Clarification.MaxTextLength);
        builder.Property(c => c.Answer).HasMaxLength(Clarification.MaxTextLength);
        builder.Ignore(c => c.IsAnnouncement);
        builder.HasIndex(c => new { c.ContestId, c.Status });
        builder.HasIndex(c => new { c.ContestId, c.RegistrationId });

        builder.HasOne<Contest>().WithMany().HasForeignKey(c => c.ContestId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<Problem>().WithMany().HasForeignKey(c => c.ProblemId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne<ContestRegistration>().WithMany().HasForeignKey(c => c.RegistrationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(c => c.AskedByUserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(c => c.AnsweredByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
