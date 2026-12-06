using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddParticipantSignals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ParticipantSignals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "char(36)", nullable: false),
                    ContestId = table.Column<Guid>(type: "char(36)", nullable: false),
                    RegistrationId = table.Column<Guid>(type: "char(36)", nullable: false),
                    UserId = table.Column<Guid>(type: "char(36)", nullable: false),
                    Kind = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false),
                    StartedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                    DurationSeconds = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParticipantSignals", x => x.Id);
                    table.CheckConstraint("CK_ParticipantSignals_Duration", "(`Kind` = 'Away' AND `DurationSeconds` >= 3) OR (`Kind` = 'ExternalPaste' AND `DurationSeconds` IS NULL)");
                    table.ForeignKey(
                        name: "FK_ParticipantSignals_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ParticipantSignals_ContestRegistrations_RegistrationId",
                        column: x => x.RegistrationId,
                        principalTable: "ContestRegistrations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ParticipantSignals_Contests_ContestId",
                        column: x => x.ContestId,
                        principalTable: "Contests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                })
                .Annotation("MySQL:Charset", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "IX_ParticipantSignals_ContestId_RegistrationId",
                table: "ParticipantSignals",
                columns: new[] { "ContestId", "RegistrationId" });

            migrationBuilder.CreateIndex(
                name: "IX_ParticipantSignals_RegistrationId",
                table: "ParticipantSignals",
                column: "RegistrationId");

            migrationBuilder.CreateIndex(
                name: "IX_ParticipantSignals_UserId",
                table: "ParticipantSignals",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ParticipantSignals");
        }
    }
}
