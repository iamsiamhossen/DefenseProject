using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPracticeSubmissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "RegistrationId",
                table: "Submissions",
                type: "char(36)",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "char(36)");

            migrationBuilder.AddColumn<bool>(
                name: "IsPractice",
                table: "Submissions",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Submissions_PracticeHasNoRegistration",
                table: "Submissions",
                sql: "(`IsPractice` = 1 AND `RegistrationId` IS NULL) OR (`IsPractice` = 0 AND `RegistrationId` IS NOT NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Submissions_PracticeHasNoRegistration",
                table: "Submissions");

            migrationBuilder.DropColumn(
                name: "IsPractice",
                table: "Submissions");

            migrationBuilder.AlterColumn<Guid>(
                name: "RegistrationId",
                table: "Submissions",
                type: "char(36)",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "char(36)",
                oldNullable: true);
        }
    }
}
