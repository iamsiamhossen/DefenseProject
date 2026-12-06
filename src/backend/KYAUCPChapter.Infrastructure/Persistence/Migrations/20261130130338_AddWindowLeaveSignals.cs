using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddWindowLeaveSignals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DurationSeconds",
                table: "ParticipantSignals",
                type: "int",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_ParticipantSignals_Duration",
                table: "ParticipantSignals",
                sql: "`DurationSeconds` IS NULL OR (`Kind` = 'WindowLeave' AND `DurationSeconds` >= 3)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ParticipantSignals_Duration",
                table: "ParticipantSignals");

            migrationBuilder.DropColumn(
                name: "DurationSeconds",
                table: "ParticipantSignals");
        }
    }
}
