using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRegistrationStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_FinalStandings_Rank",
                table: "FinalStandings");

            migrationBuilder.AlterColumn<int>(
                name: "Rank",
                table: "FinalStandings",
                type: "int",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "int");

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "ContestRegistrations",
                type: "varchar(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "Active");

            migrationBuilder.AddColumn<DateTime>(
                name: "StatusChangedAt",
                table: "ContestRegistrations",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "StatusChangedByUserId",
                table: "ContestRegistrations",
                type: "char(36)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StatusReason",
                table: "ContestRegistrations",
                type: "varchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_FinalStandings_Rank",
                table: "FinalStandings",
                sql: "`Rank` IS NULL OR `Rank` >= 1");

            migrationBuilder.CreateIndex(
                name: "IX_ContestRegistrations_StatusChangedByUserId",
                table: "ContestRegistrations",
                column: "StatusChangedByUserId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ContestRegistrations_StatusReason",
                table: "ContestRegistrations",
                sql: "`Status` = 'Active' OR (`StatusReason` IS NOT NULL AND `StatusChangedAt` IS NOT NULL)");

            migrationBuilder.AddForeignKey(
                name: "FK_ContestRegistrations_AspNetUsers_StatusChangedByUserId",
                table: "ContestRegistrations",
                column: "StatusChangedByUserId",
                principalTable: "AspNetUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ContestRegistrations_AspNetUsers_StatusChangedByUserId",
                table: "ContestRegistrations");

            migrationBuilder.DropCheckConstraint(
                name: "CK_FinalStandings_Rank",
                table: "FinalStandings");

            migrationBuilder.DropIndex(
                name: "IX_ContestRegistrations_StatusChangedByUserId",
                table: "ContestRegistrations");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ContestRegistrations_StatusReason",
                table: "ContestRegistrations");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "ContestRegistrations");

            migrationBuilder.DropColumn(
                name: "StatusChangedAt",
                table: "ContestRegistrations");

            migrationBuilder.DropColumn(
                name: "StatusChangedByUserId",
                table: "ContestRegistrations");

            migrationBuilder.DropColumn(
                name: "StatusReason",
                table: "ContestRegistrations");

            migrationBuilder.AlterColumn<int>(
                name: "Rank",
                table: "FinalStandings",
                type: "int",
                nullable: false,
                defaultValue: 0,
                oldClrType: typeof(int),
                oldType: "int",
                oldNullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_FinalStandings_Rank",
                table: "FinalStandings",
                sql: "`Rank` >= 1");
        }
    }
}
