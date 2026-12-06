using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddClarifications : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Clarifications",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "char(36)", nullable: false),
                    ContestId = table.Column<Guid>(type: "char(36)", nullable: false),
                    ProblemId = table.Column<Guid>(type: "char(36)", nullable: true),
                    RegistrationId = table.Column<Guid>(type: "char(36)", nullable: true),
                    AskedByUserId = table.Column<Guid>(type: "char(36)", nullable: true),
                    Question = table.Column<string>(type: "varchar(2000)", maxLength: 2000, nullable: true),
                    AskedAt = table.Column<DateTime>(type: "datetime(6)", nullable: true),
                    Status = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: false),
                    Audience = table.Column<string>(type: "varchar(32)", maxLength: 32, nullable: true),
                    Answer = table.Column<string>(type: "varchar(2000)", maxLength: 2000, nullable: true),
                    AnsweredByUserId = table.Column<Guid>(type: "char(36)", nullable: true),
                    AnsweredAt = table.Column<DateTime>(type: "datetime(6)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Clarifications", x => x.Id);
                    table.CheckConstraint("CK_Clarifications_QuestionOrAnnouncement", "(`RegistrationId` IS NULL AND `Question` IS NULL AND `Answer` IS NOT NULL) OR (`RegistrationId` IS NOT NULL AND `Question` IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_Clarifications_AspNetUsers_AnsweredByUserId",
                        column: x => x.AnsweredByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Clarifications_AspNetUsers_AskedByUserId",
                        column: x => x.AskedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Clarifications_ContestRegistrations_RegistrationId",
                        column: x => x.RegistrationId,
                        principalTable: "ContestRegistrations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Clarifications_Contests_ContestId",
                        column: x => x.ContestId,
                        principalTable: "Contests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Clarifications_Problems_ProblemId",
                        column: x => x.ProblemId,
                        principalTable: "Problems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                })
                .Annotation("MySQL:Charset", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "IX_Clarifications_AnsweredByUserId",
                table: "Clarifications",
                column: "AnsweredByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Clarifications_AskedByUserId",
                table: "Clarifications",
                column: "AskedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Clarifications_ContestId_RegistrationId",
                table: "Clarifications",
                columns: new[] { "ContestId", "RegistrationId" });

            migrationBuilder.CreateIndex(
                name: "IX_Clarifications_ContestId_Status",
                table: "Clarifications",
                columns: new[] { "ContestId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_Clarifications_ProblemId",
                table: "Clarifications",
                column: "ProblemId");

            migrationBuilder.CreateIndex(
                name: "IX_Clarifications_RegistrationId",
                table: "Clarifications",
                column: "RegistrationId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Clarifications");
        }
    }
}
