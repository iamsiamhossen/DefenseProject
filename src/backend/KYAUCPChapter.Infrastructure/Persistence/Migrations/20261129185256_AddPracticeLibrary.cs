using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPracticeLibrary : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsPracticeLibrary",
                table: "Contests",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            var createdAt = new DateTime(2026, 11, 30, 0, 0, 0, DateTimeKind.Utc);
            migrationBuilder.InsertData(
                table: "Contests",
                columns: ["Id", "Title", "Description", "Mode", "Status", "RegistrationOpensAt", "RegistrationClosesAt", "StartsAt", "DurationMinutes", "FreezeAt", "FinalizedAt", "IsPracticeLibrary"],
                values: new object[] { new Guid("0199d000-0000-7000-8000-00000000d001"), "Practice library", "", "Individual", "Finalized", createdAt, createdAt, createdAt, 1, null, createdAt, true });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "Contests",
                keyColumn: "Id",
                keyValue: new Guid("0199d000-0000-7000-8000-00000000d001"));

            migrationBuilder.DropColumn(
                name: "IsPracticeLibrary",
                table: "Contests");
        }
    }
}
