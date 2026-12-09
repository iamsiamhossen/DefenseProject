using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using MySql.EntityFrameworkCore.Extensions;

namespace KYAUCPChapter.Infrastructure.Persistence.Configurations;

internal sealed class ProblemConfiguration : IEntityTypeConfiguration<Problem>
{
    public void Configure(EntityTypeBuilder<Problem> builder)
    {
        builder.ToTable("Problems");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();
        builder.Property(p => p.Label).HasMaxLength(FieldLengths.ProblemLabel).ForMySQLHasCollation(Collations.CaseInsensitiveAccentSensitive);
        builder.Property(p => p.Title).HasMaxLength(FieldLengths.ProblemTitle);
        builder.Property(p => p.Statement).HasColumnType("longtext");
        builder.Property(p => p.ExternalProblemId).HasMaxLength(FieldLengths.TophProblemId);
        builder.Property(p => p.ExternalProblemUrl).HasMaxLength(FieldLengths.TophProblemUrl);
        builder.Property(p => p.CaseSensitive).HasDefaultValue(false);
        builder.Property(p => p.SpaceChangeSensitive).HasDefaultValue(false);
        builder.Ignore(p => p.OutputChecking);
        builder.Property(p => p.Difficulty).HasConversion<string>().HasMaxLength(16);
        builder.Property(p => p.Tags)
            .HasConversion(
                tags => string.Join(',', tags),
                text => text.Length == 0 ? new List<ProblemTag>() : text.Split(',', StringSplitOptions.None).Select(Enum.Parse<ProblemTag>).ToList(),
                new ValueComparer<IReadOnlyList<ProblemTag>>(
                    (left, right) => left!.SequenceEqual(right!),
                    tags => tags.Aggregate(0, (hash, tag) => HashCode.Combine(hash, tag)),
                    tags => tags.ToList()))
            .HasMaxLength(FieldLengths.ProblemTags);
        builder.HasIndex(p => new { p.ContestId, p.Label }).IsUnique();

        builder.HasMany(p => p.TestCases)
            .WithOne()
            .HasForeignKey(t => t.ProblemId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(p => p.TestCases).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}
