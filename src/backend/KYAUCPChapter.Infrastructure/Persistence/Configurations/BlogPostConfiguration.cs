using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Blog;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KYAUCPChapter.Infrastructure.Persistence.Configurations;

internal sealed class BlogPostConfiguration : IEntityTypeConfiguration<BlogPost>
{
    public void Configure(EntityTypeBuilder<BlogPost> builder)
    {
        builder.ToTable("BlogPosts");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();
        builder.Property(p => p.Title).HasMaxLength(FieldLengths.BlogTitle);
        builder.Property(p => p.Summary).HasMaxLength(FieldLengths.BlogSummary);
        builder.Property(p => p.Body).HasColumnType("mediumtext");
        builder.HasIndex(p => new { p.Category, p.PublishedAt });
        builder.HasIndex(p => p.PublishedAt);
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(p => p.AuthorUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
