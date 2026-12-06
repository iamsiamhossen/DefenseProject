using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using MySql.EntityFrameworkCore.Extensions;

namespace KYAUCPChapter.Infrastructure.Persistence.Configurations;

internal sealed class ApplicationUserConfiguration : IEntityTypeConfiguration<ApplicationUser>
{
    public void Configure(EntityTypeBuilder<ApplicationUser> builder)
    {
        builder.Property(u => u.FullName).HasMaxLength(FieldLengths.FullName);
        builder.Property(u => u.StudentId).HasMaxLength(FieldLengths.StudentId);
        builder.Property(u => u.NormalizedStudentId).HasMaxLength(FieldLengths.StudentId).ForMySQLHasCollation(Collations.Binary);
        builder.HasIndex(u => u.NormalizedStudentId).IsUnique();
        builder.Property(u => u.Batch).HasMaxLength(FieldLengths.Batch);
        builder.Property(u => u.Department).HasMaxLength(FieldLengths.Department);
        builder.Property(u => u.Designation).HasMaxLength(FieldLengths.Designation);
        builder.Property(u => u.Phone).HasMaxLength(FieldLengths.Phone);
        builder.Property(u => u.ApprovalStatus).HasConversion<string>().HasMaxLength(20);
        builder.Property(u => u.ApprovalReason).HasMaxLength(FieldLengths.ApprovalReason);
        builder.ToTable(t => t.HasCheckConstraint(
            "CK_AspNetUsers_ApprovalReason",
            "`ApprovalStatus` <> 'Rejected' OR (`ApprovalReason` IS NOT NULL AND `ApprovalReason` <> '')"));
    }
}
