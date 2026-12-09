using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KYAUCPChapter.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOutputChecking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CaseSensitive",
                table: "Problems",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<double>(
                name: "FloatAbsoluteTolerance",
                table: "Problems",
                type: "double",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "FloatRelativeTolerance",
                table: "Problems",
                type: "double",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "SpaceChangeSensitive",
                table: "Problems",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CaseSensitive",
                table: "Problems");

            migrationBuilder.DropColumn(
                name: "FloatAbsoluteTolerance",
                table: "Problems");

            migrationBuilder.DropColumn(
                name: "FloatRelativeTolerance",
                table: "Problems");

            migrationBuilder.DropColumn(
                name: "SpaceChangeSensitive",
                table: "Problems");
        }
    }
}
