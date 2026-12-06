using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ReplaceAwayWithFullscreenSignals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM `ParticipantSignals` WHERE `Kind` = 'Away';");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ParticipantSignals_Duration",
                table: "ParticipantSignals");

            migrationBuilder.DropColumn(
                name: "DurationSeconds",
                table: "ParticipantSignals");

            migrationBuilder.RenameColumn(
                name: "StartedAt",
                table: "ParticipantSignals",
                newName: "OccurredAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "OccurredAt",
                table: "ParticipantSignals",
                newName: "StartedAt");

            migrationBuilder.AddColumn<int>(
                name: "DurationSeconds",
                table: "ParticipantSignals",
                type: "int",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ParticipantSignals_Duration",
                table: "ParticipantSignals",
                sql: "(`Kind` = 'Away' AND `DurationSeconds` >= 3) OR (`Kind` = 'ExternalPaste' AND `DurationSeconds` IS NULL)");
        }
    }
}
